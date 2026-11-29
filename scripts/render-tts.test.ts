import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyPronunciations,
  buildGenerateContentBody,
  computeSceneHash,
  encodePcmToMp3,
  extractChapterTitleFromManifest,
  extractPcmFromAudioBuffer,
  isProductionChapterOutput,
  normalizePcm,
  PCM_SAMPLE_RATE,
  stitchPcmChunks,
  syncCalendarChapterTitle,
  usesSpeechMetadata,
  validateManifest,
} from './render-tts.js';

function createWavBuffer(
  pcmSamples: Int16Array,
  sampleRate = PCM_SAMPLE_RATE,
  extraChunk?: { id: string; payload: Buffer },
): Buffer {
  const dataBytes = Buffer.from(pcmSamples.buffer, pcmSamples.byteOffset, pcmSamples.byteLength);
  const fmtChunk = Buffer.alloc(24);
  fmtChunk.write('fmt ', 0, 'ascii');
  fmtChunk.writeUInt32LE(16, 4);
  fmtChunk.writeUInt16LE(1, 8); // PCM
  fmtChunk.writeUInt16LE(1, 10); // Mono
  fmtChunk.writeUInt32LE(sampleRate, 12);
  fmtChunk.writeUInt32LE(sampleRate * 2, 16); // ByteRate
  fmtChunk.writeUInt16LE(2, 20); // BlockAlign
  fmtChunk.writeUInt16LE(16, 22); // BitsPerSample

  const chunks: Buffer[] = [fmtChunk];
  if (extraChunk) {
    const pad = extraChunk.payload.length % 2;
    const header = Buffer.alloc(8);
    header.write(extraChunk.id, 0, 'ascii');
    header.writeUInt32LE(extraChunk.payload.length, 4);
    chunks.push(header, extraChunk.payload);
    if (pad) chunks.push(Buffer.alloc(1));
  }

  const dataHeader = Buffer.alloc(8);
  dataHeader.write('data', 0, 'ascii');
  dataHeader.writeUInt32LE(dataBytes.length, 4);
  chunks.push(dataHeader, dataBytes);

  const body = Buffer.concat(chunks);
  const riffHeader = Buffer.alloc(12);
  riffHeader.write('RIFF', 0, 'ascii');
  riffHeader.writeUInt32LE(4 + body.length, 4);
  riffHeader.write('WAVE', 8, 'ascii');
  return Buffer.concat([riffHeader, body]);
}

describe('render-tts', () => {
  it('validates the Türchen 1 manifest cleanly', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'story/tts/01-bernsteinlicht.json'), 'utf8'),
    );
    const manifest = validateManifest(raw);
    expect(manifest.day).toBe(1);
    expect(manifest.voice).toBe('Charon');
    expect(manifest.scenes.length).toBeGreaterThanOrEqual(4);
  });

  it('uses speechMetadata.style and requests AUDIO_L16 24kHz for Gemini 3.8+ TTS', () => {
    const manifest = validateManifest({
      day: 1,
      slug: 'test',
      outputFile: 'content/audio/01.mp3',
      model: 'gemini-3.8-flash-tts',
      voice: 'Algieba',
      languageCode: 'de-DE',
      baseStyle: 'warm, calm audiobook narration',
      scenes: [{ id: 's1', style: 'quiet suspense', pauseAfterMs: 1000, text: 'Hallo Welt.' }],
    });

    const body = buildGenerateContentBody(manifest, manifest.scenes[0]);
    const part = body.contents[0].parts[0] as { text: string; speechMetadata?: { style: string } };
    expect(part.text).toBe('Hallo Welt.');
    expect(part.speechMetadata?.style).toBe('warm, calm audiobook narration; quiet suspense');
    expect('responseFormat' in body.generationConfig && body.generationConfig.responseFormat?.audio).toEqual({
      mimeType: 'AUDIO_L16',
      sampleRate: 24000,
    });
    expect(body.generationConfig.speechConfig.languageCode).toBe('de-DE');
    expect(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig?.voiceName).toBe('Algieba');
  });

  it('supports custom Voice Design / Remix IDs via voiceConfig.voice and future Gemini 4+ models', () => {
    expect(usesSpeechMetadata('gemini-3.8-flash-tts')).toBe(true);
    expect(usesSpeechMetadata('gemini-4.0-flash-tts')).toBe(true);
    expect(usesSpeechMetadata('gemini-3.1-flash-tts-preview')).toBe(false);
    expect(usesSpeechMetadata('gemini-2.5-flash-preview-tts')).toBe(false);

    const manifest = validateManifest({
      day: 1,
      slug: 'test',
      outputFile: 'content/audio/01.mp3',
      model: 'gemini-3.8-flash-tts',
      voice: 'voice_abc123',
      baseStyle: '',
      scenes: [{ id: 's1', style: 'warm', pauseAfterMs: 1000, text: 'Hallo Welt.' }],
    });

    const body = buildGenerateContentBody(manifest, manifest.scenes[0]);
    const part = body.contents[0].parts[0] as { text: string; speechMetadata?: { style: string } };
    expect(part.speechMetadata?.style).toBe('warm');
    expect(body.generationConfig.speechConfig.voiceConfig).toEqual({ voice: 'voice_abc123' });
  });

  it('falls back to explicit legacy prompt block for Gemini 2.5 / 3.1 TTS', () => {
    const manifest = validateManifest({
      day: 1,
      slug: 'test',
      outputFile: 'content/audio/01.mp3',
      model: 'gemini-2.5-flash-preview-tts',
      voice: 'Algieba',
      baseStyle: 'warm audiobook narration',
      scenes: [{ id: 's1', style: 'quiet suspense', pauseAfterMs: 1000, text: 'Hallo Welt.' }],
    });

    const body = buildGenerateContentBody(manifest, manifest.scenes[0]) as {
      contents: Array<{ parts: Array<{ text: string; speechMetadata?: { style: string } }> }>;
    };
    const part = body.contents[0].parts[0];
    expect(part.speechMetadata).toBeUndefined();
    expect(part.text).toContain('#### TRANSCRIPT');
    expect(part.text).toContain('Do not read the style notes.');
    expect(part.text).toContain('Hallo Welt.');
  });

  it('applies pronunciations longest-first in a single pass and preserves inline vocal tags', () => {
    const text = 'May lief über den Weg. <short pause> Im Mai schien die Sonne, May-Tag und Mays Ohr.';
    const replaced = applyPronunciations(text, {
      May: 'Mäi',
      'May-Tag': 'Mäitag',
      Mays: 'Mäis',
      short: 'SCHORT',
    });
    expect(replaced).toBe('Mäi lief über den Weg. <short pause> Im Mai schien die Sonne, Mäitag und Mäis Ohr.');
  });

  it('changes scene hash when style, text, or voice changes', () => {
    const base = validateManifest({
      day: 1,
      slug: 'test',
      outputFile: 'content/audio/01.mp3',
      model: 'gemini-3.8-flash-tts',
      voice: 'Algieba',
      baseStyle: 'warm audiobook narration',
      scenes: [{ id: 's1', style: 'warm', pauseAfterMs: 1000, text: 'Hallo Welt.' }],
    });

    const h1 = computeSceneHash(base, base.scenes[0]);
    const h2 = computeSceneHash(base, { ...base.scenes[0], style: 'hushed suspense' });
    const h3 = computeSceneHash({ ...base, voice: 'Puck' }, base.scenes[0]);

    expect(h1).not.toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('strips standard and extended WAV RIFF headers cleanly and validates sample rate', () => {
    const original = new Int16Array([0, 1200, -1200, 15000, -15000, 42]);
    const wav = createWavBuffer(original, PCM_SAMPLE_RATE, {
      id: 'JUNK',
      payload: Buffer.from('odd', 'ascii'), // 3 bytes -> tests RIFF 2-byte alignment padding
    });

    const extracted = extractPcmFromAudioBuffer(wav, 'audio/wav', PCM_SAMPLE_RATE);
    expect(Array.from(extracted)).toEqual(Array.from(original));

    const wrongRateWav = createWavBuffer(original, 16000);
    expect(() => extractPcmFromAudioBuffer(wrongRateWav, 'audio/wav', PCM_SAMPLE_RATE)).toThrow(/16000 Hz/);

    const rawBuf = Buffer.from(original.buffer, original.byteOffset, original.byteLength);
    const extractedRaw = extractPcmFromAudioBuffer(rawBuf, 'audio/L16;codec=pcm;rate=24000', PCM_SAMPLE_RATE);
    expect(Array.from(extractedRaw)).toEqual(Array.from(original));
  });

  it('normalizes chapter-wide while preserving quiet/loud scene dynamics and encodes valid MP3 bytes', () => {
    const len = Math.round(PCM_SAMPLE_RATE * 0.2);
    const loudTone = new Int16Array(len);
    const quietTone = new Int16Array(len);
    for (let i = 0; i < len; i++) {
      const wave = Math.sin((2 * Math.PI * 440 * i) / PCM_SAMPLE_RATE);
      loudTone[i] = Math.round(wave * 3000);
      quietTone[i] = Math.round(wave * 1000);
    }

    const normalized = normalizePcm(loudTone);
    const maxBefore = Math.max(...Array.from(loudTone, Math.abs));
    const maxAfter = Math.max(...Array.from(normalized, Math.abs));
    expect(maxAfter).toBeGreaterThan(maxBefore);
    expect(maxAfter).toBeLessThanOrEqual(32767);

    const stitched = stitchPcmChunks(
      [
        { samples: loudTone, pauseAfterMs: 500 },
        { samples: quietTone, pauseAfterMs: 0 },
      ],
      PCM_SAMPLE_RATE,
      250,
    );
    const expectedSamples = len + Math.round(PCM_SAMPLE_RATE * 0.5) + len + Math.round(PCM_SAMPLE_RATE * 0.25);
    expect(stitched.length).toBe(expectedSamples);

    // Chapter-wide normalization preserves the 3:1 relative amplitude ratio between loud and quiet scenes
    const loudSection = stitched.subarray(0, len);
    const quietOffset = len + Math.round(PCM_SAMPLE_RATE * 0.5);
    const quietSection = stitched.subarray(quietOffset, quietOffset + len);
    const loudPeak = Math.max(...Array.from(loudSection, Math.abs));
    const quietPeak = Math.max(...Array.from(quietSection, Math.abs));
    expect(loudPeak / quietPeak).toBeCloseTo(3.0, 1);

    const mp3 = encodePcmToMp3(stitched, PCM_SAMPLE_RATE, 128);
    expect(mp3.byteLength).toBeGreaterThan(1000);
    expect(mp3[0]).toBe(0xff);
    expect((mp3[1] & 0xe0) === 0xe0).toBe(true);
  });

  it('extracts chapter titles and syncs calendar.config.json for production chapter outputs', () => {
    expect(isProductionChapterOutput('content/audio/01.mp3', 1)).toBe(true);
    expect(isProductionChapterOutput('content/audio/01-probe-charon.mp3', 1)).toBe(false);

    const manifest = validateManifest({
      day: 5,
      slug: '05-der-verbuendete',
      outputFile: 'content/audio/05.mp3',
      model: 'gemini-3.8-flash-tts',
      voice: 'Charon',
      baseStyle: 'warm',
      scenes: [{ id: '00-ansage', style: 'warm', pauseAfterMs: 1600, text: 'Türchen fünf. Der Verbündete.' }],
    });
    expect(extractChapterTitleFromManifest(manifest)).toBe('Der Verbündete');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-sync-'));
    const cfgPath = path.join(tmpDir, 'calendar.config.json');
    fs.writeFileSync(cfgPath, JSON.stringify({ chapters: { '5': { title: 'Kapitel 5' } } }), 'utf8');

    expect(syncCalendarChapterTitle(5, 'Der Verbündete', cfgPath)).toBe(true);
    expect(syncCalendarChapterTitle(5, 'Der Verbündete', cfgPath)).toBe(false);
    const updated = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    expect(updated.chapters['5'].title).toBe('Der Verbündete');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
