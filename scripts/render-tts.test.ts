import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyPronunciations,
  buildGenerateContentBody,
  computeSceneHash,
  encodePcmToMp3,
  normalizePcm,
  PCM_SAMPLE_RATE,
  stitchPcmChunks,
  validateManifest,
} from './render-tts.js';

describe('render-tts', () => {
  it('validates the Türchen 1 manifest cleanly', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'story/tts/01-bernsteinlicht.json'), 'utf8'),
    );
    const manifest = validateManifest(raw);
    expect(manifest.day).toBe(1);
    expect(manifest.voice).toBe('Algieba');
    expect(manifest.scenes.length).toBeGreaterThanOrEqual(4);
  });

  it('uses speechMetadata.style with clean verbatim transcript for Gemini 3.8 TTS', () => {
    const manifest = validateManifest({
      day: 1,
      slug: 'test',
      outputFile: 'content/audio/01.mp3',
      model: 'gemini-3.8-flash-tts',
      voice: 'Algieba',
      baseStyle: 'warm German audiobook narrator',
      scenes: [{ id: 's1', style: 'quiet suspense', pauseAfterMs: 1000, text: 'Hallo Welt.' }],
    });

    const body = buildGenerateContentBody(manifest, manifest.scenes[0]);
    const part = body.contents[0].parts[0] as { text: string; speechMetadata?: { style: string } };
    expect(part.text).toBe('Hallo Welt.');
    expect(part.speechMetadata?.style).toBe('warm German audiobook narrator; quiet suspense');
  });

  it('falls back to legacy director notes block for Gemini 2.5 TTS', () => {
    const manifest = validateManifest({
      day: 1,
      slug: 'test',
      outputFile: 'content/audio/01.mp3',
      model: 'gemini-2.5-flash-preview-tts',
      voice: 'Algieba',
      baseStyle: 'warm German audiobook narrator',
      scenes: [{ id: 's1', style: 'quiet suspense', pauseAfterMs: 1000, text: 'Hallo Welt.' }],
    });

    const body = buildGenerateContentBody(manifest, manifest.scenes[0]);
    const part = body.contents[0].parts[0] as { text: string; speechMetadata?: { style: string } };
    expect(part.speechMetadata).toBeUndefined();
    expect(part.text).toContain("[DIRECTOR'S NOTES]");
    expect(part.text).toContain('Hallo Welt.');
  });

  it('applies pronunciation replacements only on whole words', () => {
    const text = 'May lief über den Weg. Im Mai schien die Sonne, und Mays Ohr stand hoch.';
    const replaced = applyPronunciations(text, { May: 'Mäi', Mays: 'Mäis' });
    expect(replaced).toBe('Mäi lief über den Weg. Im Mai schien die Sonne, und Mäis Ohr stand hoch.');
  });

  it('changes scene hash when style, text, or voice changes', () => {
    const base = validateManifest({
      day: 1,
      slug: 'test',
      outputFile: 'content/audio/01.mp3',
      model: 'gemini-3.8-flash-tts',
      voice: 'Algieba',
      baseStyle: 'warm German audiobook narrator',
      scenes: [{ id: 's1', style: 'warm', pauseAfterMs: 1000, text: 'Hallo Welt.' }],
    });

    const h1 = computeSceneHash(base, base.scenes[0]);
    const h2 = computeSceneHash(base, { ...base.scenes[0], style: 'hushed suspense' });
    const h3 = computeSceneHash({ ...base, voice: 'Puck' }, base.scenes[0]);

    expect(h1).not.toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('normalizes PCM, inserts exact silence between chunks, and encodes valid MP3 bytes', () => {
    const len = Math.round(PCM_SAMPLE_RATE * 0.2);
    const tone = new Int16Array(len);
    for (let i = 0; i < len; i++) {
      tone[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / PCM_SAMPLE_RATE) * 1500);
    }

    const normalized = normalizePcm(tone);
    const maxBefore = Math.max(...Array.from(tone, Math.abs));
    const maxAfter = Math.max(...Array.from(normalized, Math.abs));
    expect(maxAfter).toBeGreaterThan(maxBefore);
    expect(maxAfter).toBeLessThanOrEqual(32767);

    const stitched = stitchPcmChunks(
      [
        { samples: tone, pauseAfterMs: 500 },
        { samples: tone, pauseAfterMs: 0 },
      ],
      PCM_SAMPLE_RATE,
      250,
    );
    const expectedSamples = len + Math.round(PCM_SAMPLE_RATE * 0.5) + len + Math.round(PCM_SAMPLE_RATE * 0.25);
    expect(stitched.length).toBe(expectedSamples);

    const mp3 = encodePcmToMp3(stitched, PCM_SAMPLE_RATE, 128);
    expect(mp3.byteLength).toBeGreaterThan(1000);
    expect(mp3[0]).toBe(0xff);
    expect((mp3[1] & 0xe0) === 0xe0).toBe(true);
  });
});
