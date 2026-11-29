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
  languageCode?: string;
  baseStyle: string;
  pronunciations?: Record<string, string>;
  scenes: TtsScene[];
}

export const PCM_SAMPLE_RATE = 24000;
const MP3_BITRATE_KBPS = 128;
const REQUEST_TIMEOUT_MS = 120_000;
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
  if (m.languageCode !== undefined && (typeof m.languageCode !== 'string' || !m.languageCode.trim())) {
    throw new Error('Manifest "languageCode" must be a non-empty BCP-47 string if provided.');
  }
  if (typeof m.baseStyle !== 'string') {
    throw new Error('Manifest "baseStyle" must be a string.');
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

/**
 * Single-pass, longest-key-first whole-word pronunciation replacement.
 * Preserves inline Gemini 3.8 vocal tags like `<short pause>` untouched.
 */
export function applyPronunciations(
  text: string,
  pronunciations?: Record<string, string>,
): string {
  if (!pronunciations) return text;
  const entries = Object.entries(pronunciations)
    .filter(([source]) => source.length > 0)
    .sort(([a], [b]) => b.length - a.length);
  if (entries.length === 0) return text;

  const replacementMap = new Map(entries);
  const pattern = entries
    .map(([source]) => source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const wordRegex = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`, 'gu');

  return text
    .split(/(<[^>]+>)/g)
    .map((segment) => {
      if (segment.startsWith('<') && segment.endsWith('>')) return segment;
      return segment.replace(wordRegex, (match) => replacementMap.get(match) ?? match);
    })
    .join('');
}

/**
 * Gemini 3.8+ TTS models use structured `speechMetadata.style` on text parts.
 * Only legacy Gemini 2.5 / 3.1 preview models use plain-text director prompt blocks.
 */
export function usesSpeechMetadata(model: string): boolean {
  return !/gemini-(?:2\.5|3\.1)\b/i.test(model);
}

export function isCustomVoiceId(voice: string): boolean {
  return /^voice(?:key)?_/i.test(voice.trim());
}

export function buildSceneStyle(manifest: TtsManifest, scene: TtsScene): string {
  const base = manifest.baseStyle.trim();
  const sceneStyle = scene.style.trim();
  if (!base) return sceneStyle;
  return `${base}; ${sceneStyle}`;
}

type VoiceConfig =
  | { voice: string; prebuiltVoiceConfig?: undefined }
  | { prebuiltVoiceConfig: { voiceName: string }; voice?: undefined };

interface SpeechConfig {
  voiceConfig: VoiceConfig;
  languageCode?: string;
}

function buildVoiceConfig(voice: string): VoiceConfig {
  if (isCustomVoiceId(voice)) {
    return { voice: voice.trim() };
  }
  return {
    prebuiltVoiceConfig: {
      voiceName: voice.trim(),
    },
  };
}

export function buildGenerateContentBody(manifest: TtsManifest, scene: TtsScene) {
  const spokenText = applyPronunciations(scene.text.trim(), manifest.pronunciations);
  const combinedStyle = buildSceneStyle(manifest, scene);
  const speechConfig: SpeechConfig = {
    voiceConfig: buildVoiceConfig(manifest.voice),
  };
  if (manifest.languageCode?.trim()) {
    speechConfig.languageCode = manifest.languageCode.trim();
  }

  if (usesSpeechMetadata(manifest.model)) {
    // Gemini 3.8+ TTS schema: verbatim transcript in `text`, delivery style in `speechMetadata.style`,
    // and explicit headerless 24kHz Linear PCM (`AUDIO_L16`) to avoid unary WAV RIFF headers.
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
        responseFormat: {
          audio: {
            mimeType: 'AUDIO_L16',
            sampleRate: PCM_SAMPLE_RATE,
          },
        },
        speechConfig,
      },
    };
  }

  // Legacy Gemini 2.5 / 3.1 TTS schema: explicit preamble + structured delimiter
  const legacyPrompt = [
    'Synthesize speech for the transcript below using the style notes. Read ONLY the text under TRANSCRIPT aloud. Do not read the style notes.',
    '',
    `Style: ${combinedStyle}`,
    '',
    '#### TRANSCRIPT',
    spokenText,
  ].join('\n');

  return {
    contents: [{ role: 'user', parts: [{ text: legacyPrompt }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig,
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

export function isProductionChapterOutput(outputFile: string, day: number): boolean {
  const normalized = outputFile.replace(/\\/g, '/');
  const padded = String(day).padStart(2, '0');
  return new RegExp(`(?:^|/)content/audio/(?:0?${day}|${padded}|day-${padded})\\.mp3$`, 'i').test(normalized);
}

/**
 * Extracts the chapter title from the spoken opening announcement
 * (e.g. "Türchen eins. Bernsteinlicht." -> "Bernsteinlicht").
 */
export function extractChapterTitleFromManifest(manifest: TtsManifest): string | undefined {
  const firstLine = manifest.scenes[0]?.text.split(/\r?\n/)[0]?.trim();
  if (!firstLine) return undefined;
  const match = firstLine.match(/^Türchen\s+[^.]+\.\s+(.+?)\.?$/i);
  const title = match?.[1]?.trim();
  return title || undefined;
}

/**
 * Syncs the extracted chapter title into content/calendar.config.json
 * so the webapp automatically displays the real chapter title.
 */
export function syncCalendarChapterTitle(
  day: number,
  title: string,
  configPath = path.resolve(process.cwd(), 'content/calendar.config.json'),
): boolean {
  if (!fs.existsSync(configPath)) return false;
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
    chapters?: Record<string, { title?: string }>;
    [key: string]: unknown;
  };
  if (!raw.chapters || typeof raw.chapters !== 'object') {
    raw.chapters = {};
  }
  const key = String(day);
  const existing = raw.chapters[key]?.title?.trim();
  if (existing === title) return false;
  raw.chapters[key] = { ...(raw.chapters[key] ?? {}), title };
  fs.writeFileSync(configPath, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
  return true;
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
 * Silence-gated RMS normalization with peak limiting.
 * Ignores quiet silence/pause samples below `gateDb` when measuring active speech RMS,
 * so pauses do not skew loudness while peak limiting prevents clipping.
 */
export function normalizePcm(
  samples: Int16Array,
  targetRmsDb = -20,
  maxPeakDb = -1.5,
  gateDb = -45,
): Int16Array {
  if (samples.length === 0) return new Int16Array(0);

  const gateAmp = Math.pow(10, gateDb / 20);
  let activeSumSq = 0;
  let activeCount = 0;
  let totalSumSq = 0;
  let peak = 0;

  for (let i = 0; i < samples.length; i++) {
    const norm = samples[i] / 32768;
    const sq = norm * norm;
    totalSumSq += sq;
    const abs = Math.abs(norm);
    if (abs > peak) peak = abs;
    if (abs >= gateAmp) {
      activeSumSq += sq;
      activeCount++;
    }
  }

  const rms = activeCount > 0 ? Math.sqrt(activeSumSq / activeCount) : Math.sqrt(totalSumSq / samples.length);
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

/**
 * Applies edge fades per scene, inserts exact silences, and normalizes across the
 * full chapter so intentional quiet/hushed scenes keep their natural dynamic contrast.
 */
export function stitchPcmChunks(
  chunks: Array<{ samples: Int16Array; pauseAfterMs: number }>,
  sampleRate = PCM_SAMPLE_RATE,
  trailingSilenceMs = 500,
): Int16Array {
  const parts: Int16Array[] = [];
  let totalLength = 0;

  for (let i = 0; i < chunks.length; i++) {
    const faded = applyEdgeFades(chunks[i].samples, sampleRate);
    parts.push(faded);
    totalLength += faded.length;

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
  return normalizePcm(combined);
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

/**
 * Extracts signed 16-bit little-endian mono PCM from either a WAV (`RIFF`/`WAVE`) container
 * or headerless raw L16 PCM bytes, validating sample rate and format.
 */
export function extractPcmFromAudioBuffer(
  buf: Buffer,
  mimeType?: string,
  expectedSampleRate = PCM_SAMPLE_RATE,
): Int16Array {
  const isWav =
    buf.byteLength >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WAVE';

  if (isWav) {
    let offset = 12;
    let audioFormat: number | undefined;
    let numChannels: number | undefined;
    let sampleRate: number | undefined;
    let bitsPerSample: number | undefined;
    let dataSlice: Buffer | undefined;

    while (offset + 8 <= buf.byteLength) {
      const chunkId = buf.toString('ascii', offset, offset + 4);
      const chunkSize = buf.readUInt32LE(offset + 4);
      const chunkDataStart = offset + 8;
      const chunkDataEnd = Math.min(chunkDataStart + chunkSize, buf.byteLength);

      if (chunkId === 'fmt ' && chunkSize >= 16 && chunkDataEnd >= chunkDataStart + 16) {
        audioFormat = buf.readUInt16LE(chunkDataStart);
        numChannels = buf.readUInt16LE(chunkDataStart + 2);
        sampleRate = buf.readUInt32LE(chunkDataStart + 4);
        bitsPerSample = buf.readUInt16LE(chunkDataStart + 14);
      } else if (chunkId === 'data') {
        dataSlice = buf.subarray(chunkDataStart, chunkDataEnd);
        break;
      }

      // RIFF chunks are padded to an even byte boundary
      offset = chunkDataStart + chunkSize + (chunkSize % 2);
    }

    if (!dataSlice) {
      throw new Error('WAV response is missing a "data" chunk.');
    }
    if (audioFormat !== undefined && audioFormat !== 1) {
      throw new Error(`Unsupported WAV audio format ${audioFormat} (expected 1 / Linear PCM).`);
    }
    if (numChannels !== undefined && numChannels !== 1) {
      throw new Error(`Unsupported WAV channel count ${numChannels} (expected 1 / mono).`);
    }
    if (bitsPerSample !== undefined && bitsPerSample !== 16) {
      throw new Error(`Unsupported WAV bit depth ${bitsPerSample} (expected 16-bit PCM).`);
    }
    if (sampleRate !== undefined && sampleRate !== expectedSampleRate) {
      throw new Error(`Unexpected WAV sample rate ${sampleRate} Hz (expected ${expectedSampleRate} Hz).`);
    }

    return bufferToInt16Array(dataSlice);
  }

  if (mimeType) {
    const rateMatch = /rate=(\d+)/i.exec(mimeType);
    if (rateMatch) {
      const reportedRate = Number(rateMatch[1]);
      if (reportedRate !== expectedSampleRate) {
        throw new Error(`Unexpected PCM sample rate ${reportedRate} Hz in mimeType "${mimeType}" (expected ${expectedSampleRate} Hz).`);
      }
    }
  }

  return bufferToInt16Array(buf);
}

interface GeminiGenerateContentResponse {
  error?: { code?: number; message?: string; status?: string };
  candidates?: Array<{
    content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> };
  }>;
}

function parseRetryDelayMs(res: Response, attempt: number): number {
  const retryAfter = res.headers.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 30_000);
    }
  }
  return 1500 * Math.pow(2, attempt - 1);
}

async function synthesizeScene(manifest: TtsManifest, scene: TtsScene, apiKey: string): Promise<Int16Array> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(manifest.model)}:generateContent`;
  const body = buildGenerateContentBody(manifest, scene);

  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      if (attempt < maxAttempts) {
        const delayMs = 1500 * Math.pow(2, attempt - 1);
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`  [Retry ${attempt}/${maxAttempts}] Network/timeout error: ${msg}. Waiting ${delayMs}ms...`);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw err;
    }

    const rawText = await res.text();
    let data: GeminiGenerateContentResponse | undefined;
    try {
      data = JSON.parse(rawText) as GeminiGenerateContentResponse;
    } catch {
      data = undefined;
    }

    if (!res.ok || data?.error) {
      const status = data?.error?.code ?? res.status;
      const msg = data?.error?.message ?? (rawText.slice(0, 200).trim() || res.statusText);
      const isRetryable = status === 429 || status >= 500;
      if (isRetryable && attempt < maxAttempts) {
        const delayMs = parseRetryDelayMs(res, attempt);
        console.warn(`  [Retry ${attempt}/${maxAttempts}] Transient error (${status}): ${msg}. Waiting ${delayMs}ms...`);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw new Error(`Gemini TTS API error (${status}) on scene "${scene.id}": ${msg}`);
    }

    const inline = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) {
      throw new Error(`Gemini TTS returned no audio data for scene "${scene.id}".`);
    }

    const audioBuffer = Buffer.from(inline.data, 'base64');
    return extractPcmFromAudioBuffer(audioBuffer, inline.mimeType, PCM_SAMPLE_RATE);
  }

  throw new Error(`Failed to synthesize scene "${scene.id}" after ${maxAttempts} attempts.`);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const force = args.includes('--force');
  const onlySceneIdx = args.indexOf('--scene');
  let onlySceneId: string | undefined;

  if (onlySceneIdx >= 0) {
    const candidate = args[onlySceneIdx + 1];
    if (!candidate || candidate.startsWith('--')) {
      console.error('❌ --scene benötigt eine Szenen-ID (z. B. --scene 02-zuhause-und-impuls).');
      process.exit(1);
    }
    onlySceneId = candidate;
  }

  const manifestArg = args.find((a, idx) => !a.startsWith('--') && (onlySceneIdx < 0 || idx !== onlySceneIdx + 1));
  if (!manifestArg) {
    console.error('Usage: npm run tts:render -- <manifest.json> [--dry-run] [--force] [--scene <id>]');
    process.exit(1);
  }

  const manifestPath = path.resolve(process.cwd(), manifestArg);
  const manifest = validateManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));

  if (onlySceneId && !manifest.scenes.some((s) => s.id === onlySceneId)) {
    const validIds = manifest.scenes.map((s) => s.id).join(', ');
    console.error(`❌ Unbekannte Szene "${onlySceneId}". Verfügbare Szenen: ${validIds}`);
    process.exit(1);
  }

  const cacheDir = path.join(CACHE_DIR, manifest.slug);
  const modeLabel = usesSpeechMetadata(manifest.model)
    ? 'speechMetadata.style + AUDIO_L16 (Gemini 3.8+)'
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
    const willRender = onlySceneId ? scene.id === onlySceneId || !cached : force || !cached;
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

  console.log('\n🎛️  Füge Szenenpausen ein, normalisiere Kapitel-Lautstärke und kodiere MP3...');
  const finalPcm = stitchPcmChunks(stitchedInput, PCM_SAMPLE_RATE);
  const mp3Buffer = encodePcmToMp3(finalPcm, PCM_SAMPLE_RATE, MP3_BITRATE_KBPS);

  const outputPath = path.resolve(process.cwd(), manifest.outputFile);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, mp3Buffer);

  if (isProductionChapterOutput(manifest.outputFile, manifest.day)) {
    const title = extractChapterTitleFromManifest(manifest);
    if (title && syncCalendarChapterTitle(manifest.day, title)) {
      console.log(`📝 Titel in content/calendar.config.json aktualisiert: Tag ${manifest.day} → "${title}"`);
    }
  }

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
