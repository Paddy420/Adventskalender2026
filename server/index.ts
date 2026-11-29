import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import {
  getEnvConfig,
  loadCalendarConfig,
  resolveAudioFile,
  resolveIntroAudioFile,
  type AudioFileInfo,
} from './config.js';
import { computeGateStatus, getDaysUntilUnlock } from './dateGate.js';
import {
  clearSessionCookie,
  isRequestAuthenticated,
  setSessionCookie,
  timingSafeCompare,
} from './auth.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use(cookieParser());

  // Prevent caching of API responses so date gating is always fresh
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/auth/status', (req, res) => {
    const env = getEnvConfig();
    const config = loadCalendarConfig();
    const { authenticated, previewMode } = isRequestAuthenticated(
      req,
      env.accessCode,
      env.cookieSecret,
      env.previewSecret,
    );
    const simulatedDateStr = previewMode && typeof req.query.date === 'string' ? req.query.date : undefined;
    const gate = computeGateStatus({
      calendarYear: config.year,
      timeZone: config.timezone,
      previewMode,
      simulatedDateStr,
    });

    res.json({
      authenticated,
      requiresCode: Boolean(env.accessCode),
      previewMode,
      simulatedDate: gate.simulatedDate,
      title: config.title,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const env = getEnvConfig();
    if (!env.accessCode) {
      setSessionCookie(res, env.cookieSecret);
      res.json({ ok: true });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code || !timingSafeCompare(code.toLowerCase(), env.accessCode.toLowerCase())) {
      res.status(401).json({ ok: false, error: 'Das Zauberwort stimmt leider nicht.' });
      return;
    }

    setSessionCookie(res, env.cookieSecret);
    res.json({ ok: true });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/calendar', (req, res) => {
    const env = getEnvConfig();
    const { authenticated, previewMode } = isRequestAuthenticated(
      req,
      env.accessCode,
      env.cookieSecret,
      env.previewSecret,
    );

    if (!authenticated) {
      res.status(401).json({ error: 'Nicht angemeldet' });
      return;
    }

    const config = loadCalendarConfig();
    const simulatedDateStr = previewMode && typeof req.query.date === 'string' ? req.query.date : undefined;
    const gate = computeGateStatus({
      calendarYear: config.year,
      timeZone: config.timezone,
      previewMode,
      simulatedDateStr,
    });

    const doors = Array.from({ length: 24 }, (_, idx) => {
      const day = idx + 1;
      const unlocked = day <= gate.maxUnlockedDay;
      const isToday = gate.todayDay === day;

      if (!unlocked) {
        return {
          day,
          unlocked: false,
          isToday: false,
          hasAudio: false,
          title: null,
          note: null,
          daysUntilUnlock: getDaysUntilUnlock(day, gate, config.year),
        };
      }

      const chapterCfg = config.chapters[String(day)];
      const audio = resolveAudioFile(day);
      return {
        day,
        unlocked: true,
        isToday,
        hasAudio: Boolean(audio),
        title: chapterCfg?.title?.trim() || `Kapitel ${day}`,
        note: chapterCfg?.note?.trim() || null,
        daysUntilUnlock: 0,
      };
    });

    res.json({
      title: config.title,
      subtitle: config.subtitle,
      year: config.year,
      timezone: config.timezone,
      serverNowIso: gate.effectiveDateIso,
      adventStartIso: gate.adventStartIso,
      isBeforeAdvent: gate.isBeforeAdvent,
      isAfterAdvent: gate.isAfterAdvent,
      todayDay: gate.todayDay,
      maxUnlockedDay: gate.maxUnlockedDay,
      previewMode: gate.previewMode,
      simulatedDate: gate.simulatedDate,
      hasIntroAudio: Boolean(resolveIntroAudioFile()),
      doors,
    });
  });

  function streamAudioFile(req: express.Request, res: express.Response, audio: AudioFileInfo) {
    const stat = fs.statSync(audio.filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    res.setHeader('Content-Type', audio.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }

      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;

      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }

      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(audio.filePath, { start, end }).pipe(res);
    } else {
      res.status(200);
      res.setHeader('Content-Length', String(fileSize));
      fs.createReadStream(audio.filePath).pipe(res);
    }
  }

  app.get('/api/audio/intro', (req, res) => {
    const env = getEnvConfig();
    const { authenticated } = isRequestAuthenticated(
      req,
      env.accessCode,
      env.cookieSecret,
      env.previewSecret,
    );

    if (!authenticated) {
      res.status(401).json({ error: 'Nicht angemeldet' });
      return;
    }

    const audio = resolveIntroAudioFile();
    if (!audio) {
      res.status(404).json({ error: 'Intro-Audio wurde noch nicht hochgeladen.' });
      return;
    }

    streamAudioFile(req, res, audio);
  });

  app.get('/api/audio/:day', (req, res) => {
    const env = getEnvConfig();
    const { authenticated, previewMode } = isRequestAuthenticated(
      req,
      env.accessCode,
      env.cookieSecret,
      env.previewSecret,
    );

    if (!authenticated) {
      res.status(401).json({ error: 'Nicht angemeldet' });
      return;
    }

    const day = Number(req.params.day);
    if (!Number.isInteger(day) || day < 1 || day > 24) {
      res.status(400).json({ error: 'Ungültiges Türchen' });
      return;
    }

    const config = loadCalendarConfig();
    const simulatedDateStr = previewMode && typeof req.query.date === 'string' ? req.query.date : undefined;
    const gate = computeGateStatus({
      calendarYear: config.year,
      timeZone: config.timezone,
      previewMode,
      simulatedDateStr,
    });

    if (day > gate.maxUnlockedDay) {
      res.status(403).json({
        error: 'Dieses Türchen ist noch verschlossen.',
        daysUntilUnlock: getDaysUntilUnlock(day, gate, config.year),
      });
      return;
    }

    const audio = resolveAudioFile(day);
    if (!audio) {
      res.status(404).json({ error: 'Audio für dieses Türchen wurde noch nicht hochgeladen.' });
      return;
    }

    streamAudioFile(req, res, audio);
  });

  // Serve built client assets in production
  const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const env = getEnvConfig();
  const app = createApp();
  app.listen(env.port, env.host, () => {
    console.log(`[adventskalender] Listening on http://${env.host}:${env.port}`);
  });
}
