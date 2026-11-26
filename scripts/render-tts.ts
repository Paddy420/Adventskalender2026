import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import lamejs from '@breezystack/lamejs';

export interface TtsScene {
  id: string;
  label?: string;
  style: string;
  pauseAfterMs: number;
  text: string;
}

export interface TtsManifest {
  day: number;
  slug: string;
  sourceFile?: string;
  outputFile: string;
  model: string;
  voice: string;
  baseStyle: string;
  pronunciations?: Record<string, string>;
  scenes: TtsScene[];
}

export const PCM_SAMPLE_RATE = 24000;
const MP3_BITRATE_KBPS = 128;
const CACHE_DIR = path.resolve(process.cwd(), '.tts-cache');

export function validateManifest(raw: unknown): TtsManifest {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Manifest must be a JSON object.');
  }
  const m = raw as Partial<TtsManifest>;
  if (typeof m.day !== 'number' || m.day < 1 || m.day > 24) {
    throw new Error('Manifest "day" must be a number between 1 and 24.');
  }
  if (!m.slug || typeof m.slug !== 'string') {
    throw new Error('Manifest "slug" is required.');
  }
  if (!m.outputFile || typeof m.outputFile !== 'string') {
    throw new Error('Manifest "outputFile" is required.');
  }
  if (!m.model || typeof m.model !== 'string') {
    throw new Error('Manifest "model" is required.');
  }
  if (!m.voice || typeof m.voice !== 'string') {
    throw new Error('Manifest "voice" is required.');
  }
  if (!m.baseStyle || typeof m.baseStyle !== 'string') {
    throw new Error('Manifest "baseStyle" is required.');
  }
  if (!Array.isArray(m.scenes) || m.scenes.length === 0) {
    throw new Error('Manifest "scenes" must be a non-empty array.');
  }

  const seenIds = new Set<string>();
  for (const scene of m.scenes) {
    if (!scene.id || typeof scene.id !== 'string') {
      throw new Error('Every scene must have a string "id".');
    }
    if (seenIds.has(scene.id)) {
      throw new Error(`Duplicate scene id: "${scene.id}".`);
    }
    seenIds.add(scene.id);
    if (typeof scene.style !== 'string' || !scene.style.trim()) {
      throw new Error(`Scene "${scene.id}" is missing a non-empty "style".`);
    }
    if (typeof scene.text !== 'string' || !scene.text.trim()) {
      throw new Error(`Scene "${scene.id}" is missing non-empty "text".`);
    }
    if (typeof scene.pauseAfterMs !== 'number' || scene.pauseAfterMs < 0) {
      throw new Error(`Scene "${scene.id}" must have a non-negative "pauseAfterMs".`);
    }
  }

  return m as TtsManifest;
}

export function applyPronunciations(
  text: string,
  pronunciations?: Record<string, string>,
): string {
  if (!pronunciations) return text;
  let result = text;
  for (const [source, replacement] of Object.entries(pronunciations)) {
    if (!source) continue;
    const escaped = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'gu');
    result = result.replace(regex, replacement);
  }
  return result;
}

export function usesSpeechMetadata(model: string): boolean {
  return /gemini-3\.8-/i.test(model);
}

export function buildSceneStyle(manifest: TtsManifest, scene: TtsScene): string {
  return `${manifest.baseStyle.trim()}; ${scene.style.trim()}`;
}

export function buildGenerateContentBody(manifest: TtsManifest, scene: TtsScene) {
  const spokenText = applyPronunciations(scene.text.trim(), manifest.pronunciations);
  const combinedStyle = buildSceneStyle(manifest, scene);

  if (usesSpeechMetadata(manifest.model)) {
    // Gemini 3.8 TTS schema: verbatim transcript in `text`, delivery style in `speechMetadata.style`
    return {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: spokenText,
              speechMetadata: {
                style: combinedStyle,
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: manifest.voice,
            },
          },
        },
      },
    };
  }

  // Legacy Gemini 2.5 / 3.1 TTS schema: structured director's notes + transcript block
  const legacyPrompt = [
    `[DIRECTOR'S NOTES]`,
    combinedStyle,
    ``,
    `[TRANSCRIPT]`,
    spokenText,
  ].join('\n');

  return {
    contents: [{ role: 'user', parts: [{ text: legacyPrompt }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: manifest.voice,
          },
        },
      },
    },
  };
}

export function computeSceneHash(manifest: TtsManifest, scene: TtsScene): string {
  const payload = JSON.stringify({
    model: manifest.model,
    body: buildGenerateContentBody(manifest, scene),
  });
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Applies short fade-in/fade-out (default 12ms) to prevent clicks at chunk boundaries.
 */
export function applyEdgeFades(samples: Int16Array, sampleRate = PCM_SAMPLE_RATE, fadeMs = 12): Int16Array {
  const out = new Int16Array(samples);
  const fadeSamples = Math.min(Math.floor((sampleRate * fadeMs) / 1000), Math.floor(out.length / 2));
  for (let i = 0; i < fadeSamples; i++) {
    const factor = i / fadeSamples;
    out[i] = Math.round(out[i] * factor);
    const tailIdx = out.length - 1 - i;
    out[tailIdx] = Math.round(out[tailIdx] * factor);
  }
  return out;
}

/**
 * Gentle RMS normalization with peak limiting so scenes have consistent audiobook loudness
 * without clipping or over-amplifying quiet passages.
 */
export function normalizePcm(samples: Int16Array, targetRmsDb = -20, maxPeakDb = -1.5): Int16Array {
  if (samples.length === 0) return new Int16Array(0);

  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const norm = samples[i] / 32768;
    sumSq += norm * norm;
    const abs = Math.abs(norm);
    if (abs > peak) peak = abs;
  }

  const rms = Math.sqrt(sumSq / samples.length);
  if (rms < 1e-6 || peak < 1e-6) return new Int16Array(samples);

  const targetRms = Math.pow(10, targetRmsDb / 20);
  const maxPeak = Math.pow(10, maxPeakDb / 20);
  const desiredGain = Math.min(targetRms / rms, maxPeak / peak, 3.0);

  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const scaled = Math.round(samples[i] * desiredGain);
    out[i] = Math.max(-32768, Math.min(32767, scaled));
  }
  return out;
}

export function stitchPcmChunks(
  chunks: Array<{ samples: Int16Array; pauseAfterMs: number }>,
  sampleRate = PCM_SAMPLE_RATE,
  trailingSilenceMs = 500,
): Int16Array {
  const parts: Int16Array[] = [];
  let totalLength = 0;

  for (let i = 0; i < chunks.length; i++) {
    const processed = applyEdgeFades(normalizePcm(chunks[i].samples), sampleRate);
    parts.push(processed);
    totalLength += processed.length;

    const pauseMs = i < chunks.length - 1 ? chunks[i].pauseAfterMs : trailingSilenceMs;
    if (pauseMs > 0) {
      const silenceSamples = Math.round((sampleRate * pauseMs) / 1000);
      parts.push(new Int16Array(silenceSamples));
      totalLength += silenceSamples;
    }
  }

  const combined = new Int16Array(totalLength);
  let offset = 0;
  for (const part of parts) {
    combined.set(part, offset);
    offset += part.length;
  }
  return combined;
}

export function encodePcmToMp3(
  samples: Int16Array,
  sampleRate = PCM_SAMPLE_RATE,
  bitrateKbps = MP3_BITRATE_KBPS,
): Buffer {
  const encoder = new lamejs.Mp3Encoder(1, sampleRate, bitrateKbps);
  const blockSize = 1152;
  const mp3Chunks: Uint8Array[] = [];

  for (let i = 0; i < samples.length; i += blockSize) {
    const slice = samples.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) mp3Chunks.push(new Uint8Array(encoded));
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) mp3Chunks.push(new Uint8Array(flushed));

  return Buffer.concat(mp3Chunks);
}

function bufferToInt16Array(buf: Buffer): Int16Array {
  const byteLength = buf.byteLength - (buf.byteLength % 2);
  const out = new Int16Array(byteLength / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = buf.readInt16LE(i * 2);
  }
  return out;
}

function int16ArrayToBuffer(samples: Int16Array): Buffer {
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
}

async function synthesizeScene(manifest: TtsManifest, scene: TtsScene, apiKey: string): Promise<Int16Array> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(manifest.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = buildGenerateContentBody(manifest, scene);

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = (await res.json()) as {
      error?: { code?: number; message?: string; status?: string };
      candidates?: Array<{
        content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> };
      }>;
    };

    if (!res.ok || data.error) {
      const status = data.error?.code ?? res.status;
      const msg = data.error?.message ?? res.statusText;
      if (status >= 500 && attempt < maxAttempts) {
        const delayMs = 1500 * attempt;
        console.warn(`  [Retry ${attempt}/${maxAttempts}] Transient error (${status}): ${msg}. Waiting ${delayMs}ms...`);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw new Error(`Gemini TTS API error (${status}) on scene "${scene.id}": ${msg}`);
    }

    const inline = data.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inline?.data) {
      throw new Error(`Gemini TTS returned no audio data for scene "${scene.id}".`);
    }

    const pcmBuffer = Buffer.from(inline.data, 'base64');
    return bufferToInt16Array(pcmBuffer);
  }

  throw new Error(`Failed to synthesize scene "${scene.id}" after ${maxAttempts} attempts.`);
}

async function main() {
  const args = process.argv.slice(2);
  const manifestArg = args.find((a) => !a.startsWith('--'));
  const dryRun = args.includes('--dry-run');
  const force = args.includes('--force');
  const onlySceneIdx = args.indexOf('--scene');
  const onlySceneId = onlySceneIdx >= 0 ? args[onlySceneIdx + 1] : undefined;

  if (!manifestArg) {
    console.error('Usage: npm run tts:render -- <manifest.json> [--dry-run] [--force] [--scene <id>]');
    process.exit(1);
  }

  const manifestPath = path.resolve(process.cwd(), manifestArg);
  const manifest = validateManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
  const cacheDir = path.join(CACHE_DIR, manifest.slug);
  const modeLabel = usesSpeechMetadata(manifest.model)
    ? 'speechMetadata.style (Gemini 3.8)'
    : 'legacy prompt block (Gemini 2.5/3.1)';

  let totalWords = 0;
  console.log(`\n📖 Manifest: ${manifest.slug} (Tag ${manifest.day})`);
  console.log(`🎙️  Model: ${manifest.model} | Voice: ${manifest.voice} | Schema: ${modeLabel}`);
  console.log(`📁 Output: ${manifest.outputFile}\n`);

  const plan = manifest.scenes.map((scene) => {
    const words = countWords(scene.text);
    totalWords += words;
    const hash = computeSceneHash(manifest, scene);
    const cacheFile = path.join(cacheDir, `${scene.id}-${hash}.pcm`);
    const cached = fs.existsSync(cacheFile);
    const willRender = force || (onlySceneId ? scene.id === onlySceneId : !cached);
    return { scene, words, hash, cacheFile, cached, willRender };
  });

  for (const item of plan) {
    const status = item.willRender ? (item.cached ? 'RE-RENDER' : 'RENDER   ') : 'CACHED   ';
    console.log(
      `  [${status}] ${item.scene.id.padEnd(29)} | ${String(item.words).padStart(4)} Wörter | Pause: ${String(item.scene.pauseAfterMs).padStart(4)}ms`,
    );
  }

  const estMinutes = (totalWords / 145).toFixed(1);
  console.log(`\nΣ ${totalWords} Wörter (~${estMinutes} Min. geschätzt bei ~145 Wörtern/Min.)`);

  if (dryRun) {
    console.log('\n✅ Dry-Run erfolgreich (keine API-Calls ausgeführt).');
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('\n❌ GEMINI_API_KEY ist nicht gesetzt.');
    process.exit(1);
  }

  fs.mkdirSync(cacheDir, { recursive: true });

  const stitchedInput: Array<{ samples: Int16Array; pauseAfterMs: number }> = [];
  for (const item of plan) {
    let samples: Int16Array;
    if (!item.willRender && item.cached) {
      samples = bufferToInt16Array(fs.readFileSync(item.cacheFile));
    } else {
      console.log(`\n🎙️  Rendere Szene "${item.scene.id}" (${item.words} Wörter)...`);
      samples = await synthesizeScene(manifest, item.scene, apiKey);
      fs.writeFileSync(item.cacheFile, int16ArrayToBuffer(samples));
      console.log(`   ✓ ${(samples.length / PCM_SAMPLE_RATE).toFixed(1)}s gespeichert im Cache.`);
    }
    stitchedInput.push({ samples, pauseAfterMs: item.scene.pauseAfterMs });
  }

  console.log('\n🎛️  Normalisiere, füge Szenenpausen ein und kodiere MP3...');
  const finalPcm = stitchPcmChunks(stitchedInput, PCM_SAMPLE_RATE);
  const mp3Buffer = encodePcmToMp3(finalPcm, PCM_SAMPLE_RATE, MP3_BITRATE_KBPS);

  const outputPath = path.resolve(process.cwd(), manifest.outputFile);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, mp3Buffer);

  const durationSec = finalPcm.length / PCM_SAMPLE_RATE;
  const mins = Math.floor(durationSec / 60);
  const secs = Math.round(durationSec % 60);
  console.log(
    `✅ Fertig: ${manifest.outputFile} (${mins}:${String(secs).padStart(2, '0')} Min., ${(mp3Buffer.byteLength / 1024 / 1024).toFixed(2)} MB)\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`\n❌ ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
