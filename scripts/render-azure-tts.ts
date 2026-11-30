import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  PCM_SAMPLE_RATE,
  applyPronunciations,
  countWords,
  encodePcmToMp3,
  extractChapterTitleFromManifest,
  extractPcmFromAudioBuffer,
  isProductionChapterOutput,
  stitchPcmChunks,
  syncCalendarChapterTitle,
  validateManifest,
  type TtsManifest,
  type TtsScene,
} from './render-tts.js';

const MP3_BITRATE_KBPS = 128;
const REQUEST_TIMEOUT_MS = 120_000;
const DEFAULT_AZURE_VOICE = 'de-DE-Florian:DragonHDLatestNeural';
const CACHE_DIR = path.resolve(process.cwd(), '.tts-cache');

function loadDotEnv(envPath = path.resolve(process.cwd(), '.env')): void {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Converts Gemini-style inline pause tags to Azure SSML `<break>` elements
 * while XML-escaping the spoken text safely.
 */
export function buildAzureSsml(manifest: TtsManifest, scene: TtsScene, voiceOverride?: string): string {
  const voice = (voiceOverride || manifest.voice || DEFAULT_AZURE_VOICE).trim();
  const lang = (manifest.languageCode || 'de-DE').trim();
  const spokenText = applyPronunciations(scene.text.trim(), manifest.pronunciations);

  const ssmlContent = spokenText
    .split(/(<[^>]+>)/g)
    .map((segment) => {
      if (segment === '<short pause>') return '<break time="450ms"/>';
      if (segment === '<long pause>') return '<break time="1000ms"/>';
      if (segment.startsWith('<') && segment.endsWith('>')) return '';
      return escapeXml(segment);
    })
    .join('');

  return [
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${escapeXml(lang)}">`,
    `  <voice name="${escapeXml(voice)}">`,
    `    ${ssmlContent}`,
    '  </voice>',
    '</speak>',
  ].join('\n');
}

function computeAzureSceneHash(ssml: string, region: string): string {
  return crypto.createHash('sha256').update(JSON.stringify({ provider: 'azure', region, ssml })).digest('hex').slice(0, 16);
}

async function synthesizeAzureScene(
  ssml: string,
  sceneId: string,
  apiKey: string,
  region: string,
): Promise<Int16Array> {
  const url = `https://${encodeURIComponent(region)}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const maxAttempts = 4;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': apiKey,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'raw-24khz-16bit-mono-pcm',
          'User-Agent': 'adventskalender-2026',
        },
        body: ssml,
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

    if (!res.ok) {
      const errText = (await res.text()).slice(0, 300).trim();
      const isRetryable = res.status === 429 || res.status >= 500;
      if (isRetryable && attempt < maxAttempts) {
        const delayMs = 2000 * Math.pow(2, attempt - 1);
        console.warn(`  [Retry ${attempt}/${maxAttempts}] Azure TTS (${res.status}): ${errText || res.statusText}. Waiting ${delayMs}ms...`);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw new Error(`Azure TTS API error (${res.status}) on scene "${sceneId}": ${errText || res.statusText}`);
    }

    const buf = Buffer.from(await res.arrayBuffer());
    return extractPcmFromAudioBuffer(buf, `audio/pcm;rate=${PCM_SAMPLE_RATE}`, PCM_SAMPLE_RATE);
  }

  throw new Error(`Failed to synthesize Azure scene "${sceneId}" after ${maxAttempts} attempts.`);
}

function getFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx < 0) return undefined;
  const val = args[idx + 1];
  return val && !val.startsWith('--') ? val : undefined;
}

async function main() {
  loadDotEnv();
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const force = args.includes('--force');
  const onlySceneId = getFlagValue(args, '--scene');
  const voiceOverride = getFlagValue(args, '--voice');
  const outputOverride = getFlagValue(args, '--out');

  const valueFlags = new Set(['--scene', '--voice', '--out']);
  const manifestArg = args.find((a, idx) => !a.startsWith('--') && (idx === 0 || !valueFlags.has(args[idx - 1])));
  if (!manifestArg) {
    console.error(
      'Usage: npm run tts:render:azure -- <manifest.json> [--voice <azureVoice>] [--out <output.mp3>] [--scene <id>] [--dry-run] [--force]',
    );
    process.exit(1);
  }

  const manifestPath = path.resolve(process.cwd(), manifestArg);
  const manifest = validateManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
  const activeVoice = voiceOverride || DEFAULT_AZURE_VOICE;
  const outputFile = outputOverride || manifest.outputFile;
  const region = (process.env.AZURE_SPEECH_REGION || 'swedencentral').trim();

  if (onlySceneId && !manifest.scenes.some((s) => s.id === onlySceneId)) {
    const validIds = manifest.scenes.map((s) => s.id).join(', ');
    console.error(`❌ Unbekannte Szene "${onlySceneId}". Verfügbare Szenen: ${validIds}`);
    process.exit(1);
  }

  const cacheDir = path.join(CACHE_DIR, `${manifest.slug}-azure`);
  let totalWords = 0;

  console.log(`\n📖 Manifest: ${manifest.slug} (Tag ${manifest.day})`);
  console.log(`🎙️  Provider: Azure AI Speech (${region}) | Voice: ${activeVoice}`);
  console.log(`📁 Output: ${outputFile}\n`);

  const plan = manifest.scenes.map((scene) => {
    const words = countWords(scene.text);
    totalWords += words;
    const ssml = buildAzureSsml(manifest, scene, activeVoice);
    const hash = computeAzureSceneHash(ssml, region);
    const cacheFile = path.join(cacheDir, `${scene.id}-${hash}.pcm`);
    const cached = fs.existsSync(cacheFile);
    const willRender = onlySceneId ? scene.id === onlySceneId || !cached : force || !cached;
    return { scene, words, ssml, cacheFile, cached, willRender };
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

  const apiKey = process.env.AZURE_SPEECH_KEY;
  if (!apiKey) {
    console.error('\n❌ AZURE_SPEECH_KEY ist nicht gesetzt (in .env oder Umgebungsvariable).');
    process.exit(1);
  }

  fs.mkdirSync(cacheDir, { recursive: true });

  const stitchedInput: Array<{ samples: Int16Array; pauseAfterMs: number }> = [];
  for (const item of plan) {
    let samples: Int16Array;
    if (!item.willRender && item.cached) {
      const buf = fs.readFileSync(item.cacheFile);
      samples = extractPcmFromAudioBuffer(buf, `audio/pcm;rate=${PCM_SAMPLE_RATE}`, PCM_SAMPLE_RATE);
    } else {
      console.log(`\n🎙️  Rendere Szene "${item.scene.id}" (${item.words} Wörter)...`);
      samples = await synthesizeAzureScene(item.ssml, item.scene.id, apiKey, region);
      fs.writeFileSync(item.cacheFile, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
      console.log(`   ✓ ${(samples.length / PCM_SAMPLE_RATE).toFixed(1)}s gespeichert im Cache.`);
    }
    stitchedInput.push({ samples, pauseAfterMs: item.scene.pauseAfterMs });
  }

  console.log('\n🎛️  Füge Szenenpausen ein, normalisiere Kapitel-Lautstärke und kodiere MP3...');
  const finalPcm = stitchPcmChunks(stitchedInput, PCM_SAMPLE_RATE);
  const mp3Buffer = encodePcmToMp3(finalPcm, PCM_SAMPLE_RATE, MP3_BITRATE_KBPS);

  const outputPath = path.resolve(process.cwd(), outputFile);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, mp3Buffer);

  if (isProductionChapterOutput(outputFile, manifest.day)) {
    const title = extractChapterTitleFromManifest(manifest);
    if (title && syncCalendarChapterTitle(manifest.day, title)) {
      console.log(`📝 Titel in content/calendar.config.json aktualisiert: Tag ${manifest.day} → "${title}"`);
    }
  }

  const durationSec = finalPcm.length / PCM_SAMPLE_RATE;
  const mins = Math.floor(durationSec / 60);
  const secs = Math.round(durationSec % 60);
  console.log(
    `✅ Fertig: ${outputFile} (${mins}:${String(secs).padStart(2, '0')} Min., ${(mp3Buffer.byteLength / 1024 / 1024).toFixed(2)} MB)\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`\n❌ ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
