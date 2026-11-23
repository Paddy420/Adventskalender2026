import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'advent_session';
const SESSION_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

export function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Compare against self to keep constant-ish time and return false
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createSessionToken(cookieSecret: string): string {
  const issuedAt = String(Date.now());
  const hmac = crypto.createHmac('sha256', cookieSecret).update(`advent:${issuedAt}`).digest('hex');
  return `${issuedAt}.${hmac}`;
}

export function verifySessionToken(token: string | undefined, cookieSecret: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [issuedAt, sig] = parts;
  if (!/^\d+$/.test(issuedAt) || !/^[a-f0-9]{64}$/.test(sig)) return false;

  const expected = crypto.createHmac('sha256', cookieSecret).update(`advent:${issuedAt}`).digest('hex');
  if (!timingSafeCompare(sig, expected)) return false;

  const age = Date.now() - Number(issuedAt);
  return age >= 0 && age <= SESSION_MAX_AGE_MS;
}

export function setSessionCookie(res: Response, cookieSecret: string): void {
  const token = createSessionToken(cookieSecret);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_MAX_AGE_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export function isValidPreviewRequest(req: Request, previewSecret: string): boolean {
  if (!previewSecret) return false;
  const raw = req.query.preview;
  if (typeof raw !== 'string' || !raw.trim()) return false;
  return timingSafeCompare(raw.trim(), previewSecret);
}

export function isRequestAuthenticated(
  req: Request,
  accessCode: string,
  cookieSecret: string,
  previewSecret: string,
): { authenticated: boolean; previewMode: boolean } {
  const previewMode = isValidPreviewRequest(req, previewSecret);
  if (previewMode) {
    return { authenticated: true, previewMode: true };
  }
  if (!accessCode) {
    return { authenticated: true, previewMode: false };
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const valid = verifySessionToken(cookieToken, cookieSecret);
  return { authenticated: valid, previewMode: false };
}
