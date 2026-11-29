import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface ChapterConfig {
  title?: string;
  note?: string;
}

export interface CalendarConfig {
  title: string;
  subtitle: string;
  year: number;
  timezone: string;
  chapters: Record<string, ChapterConfig>;
}

export interface AudioFileInfo {
  filePath: string;
  mimeType: string;
  extension: string;
}

const DEFAULT_CONFIG: CalendarConfig = {
  title: 'Svenja Noll und die verlorenen Jahre',
  subtitle: 'Ein Hörbuch-Adventskalender nur für dich',
  year: 2026,
  timezone: 'Europe/Berlin',
  chapters: {},
};

const AUDIO_EXTENSIONS: Array<{ ext: string; mime: string }> = [
  { ext: '.mp3', mime: 'audio/mpeg' },
  { ext: '.m4a', mime: 'audio/mp4' },
  { ext: '.ogg', mime: 'audio/ogg' },
  { ext: '.wav', mime: 'audio/wav' },
];

export const CONTENT_DIR = path.resolve(process.cwd(), 'content');
export const AUDIO_DIR = path.join(CONTENT_DIR, 'audio');
export const CONFIG_PATH = path.join(CONTENT_DIR, 'calendar.config.json');

export function loadCalendarConfig(): CalendarConfig {
  try {
    if (!fs.existsSync(CONFIG_PATH)) {
      return DEFAULT_CONFIG;
    }
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CalendarConfig>;
    return {
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : DEFAULT_CONFIG.title,
      subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle.trim() : DEFAULT_CONFIG.subtitle,
      year: typeof parsed.year === 'number' && Number.isInteger(parsed.year) ? parsed.year : DEFAULT_CONFIG.year,
      timezone: typeof parsed.timezone === 'string' && parsed.timezone.trim() ? parsed.timezone.trim() : DEFAULT_CONFIG.timezone,
      chapters: parsed.chapters && typeof parsed.chapters === 'object' ? parsed.chapters : {},
    };
  } catch (err) {
    console.error('[config] Failed to parse calendar.config.json, using defaults:', err);
    return DEFAULT_CONFIG;
  }
}

function resolveAudioFromCandidates(candidates: string[], audioDir = AUDIO_DIR): AudioFileInfo | null {
  if (!fs.existsSync(audioDir)) {
    return null;
  }

  for (const baseName of candidates) {
    for (const { ext, mime } of AUDIO_EXTENSIONS) {
      const fullPath = path.join(audioDir, `${baseName}${ext}`);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        return { filePath: fullPath, mimeType: mime, extension: ext };
      }
    }
  }

  return null;
}

export function resolveAudioFile(day: number, audioDir = AUDIO_DIR): AudioFileInfo | null {
  if (!Number.isInteger(day) || day < 1 || day > 24) {
    return null;
  }

  const padded = String(day).padStart(2, '0');
  const candidates = [padded, String(day), `day-${padded}`, `day-${day}`, `tuerchen-${padded}`, `tuerchen-${day}`];
  return resolveAudioFromCandidates(candidates, audioDir);
}

export function resolveIntroAudioFile(audioDir = AUDIO_DIR): AudioFileInfo | null {
  return resolveAudioFromCandidates(['intro', '00-intro', '00'], audioDir);
}

const FALLBACK_COOKIE_SECRET = crypto.randomBytes(32).toString('hex');
export const DEFAULT_ACCESS_CODE = 'svenja2026';
export const DEFAULT_PREVIEW_SECRET = 'advent-preview-2026';

export function getEnvConfig() {
  const rawAccessCode = process.env.ACCESS_CODE?.trim();
  const accessCode =
    rawAccessCode === 'none' || rawAccessCode === 'off'
      ? ''
      : rawAccessCode || DEFAULT_ACCESS_CODE;
  const previewSecret = (process.env.PREVIEW_SECRET ?? '').trim() || DEFAULT_PREVIEW_SECRET;
  const cookieSecret = (process.env.COOKIE_SECRET ?? '').trim() || accessCode || FALLBACK_COOKIE_SECRET;
  const port = Number(process.env.PORT ?? 3000) || 3000;
  const host = process.env.HOST ?? '0.0.0.0';

  return {
    accessCode,
    previewSecret,
    cookieSecret,
    port,
    host,
  };
}
