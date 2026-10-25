import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { db } from './db.ts';

export const SESSION_COOKIE = 'hp_session';
const SESSION_DAYS = 365;

export interface SessionUser {
	id: string;
	name: string;
	username: string;
	householdId: string;
}

export function hashPassword(password: string): string {
	const salt = randomBytes(16);
	const hash = scryptSync(password, salt, 64);
	return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
	const [algo, saltB64, hashB64] = stored.split('$');
	if (algo !== 'scrypt' || !saltB64 || !hashB64) return false;
	const expected = Buffer.from(hashB64, 'base64');
	const actual = scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length);
	return timingSafeEqual(expected, actual);
}

export function hasAnyUser(): boolean {
	return !!db.prepare('SELECT 1 FROM users LIMIT 1').get();
}

export function createHousehold(name: string): string {
	const id = randomUUID();
	db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(id, name, Date.now());
	return id;
}

export function createUser(householdId: string, name: string, username: string, password: string): string {
	const id = randomUUID();
	db.prepare(
		'INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	).run(id, householdId, name.trim(), username.trim().toLowerCase(), hashPassword(password), Date.now());
	return id;
}

export function usernameTaken(username: string): boolean {
	return !!db.prepare('SELECT 1 FROM users WHERE username = ?').get(username.trim().toLowerCase());
}

export function checkLogin(username: string, password: string): string | null {
	const u = db
		.prepare('SELECT id, password_hash FROM users WHERE username = ?')
		.get(username.trim().toLowerCase()) as { id: string; password_hash: string } | undefined;
	if (!u || !verifyPassword(password, u.password_hash)) return null;
	return u.id;
}

export function setPassword(userId: string, password: string) {
	db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), userId);
}

export function isSecureRequest(request: Request, url: URL): boolean {
	const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
	return proto === 'https' || url.protocol === 'https:';
}

export function startSession(userId: string, cookies: Cookies, secure: boolean) {
	const id = randomBytes(32).toString('base64url');
	const expires = Date.now() + SESSION_DAYS * 86400_000;
	db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(id, userId, expires);
	cookies.set(SESSION_COOKIE, id, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: SESSION_DAYS * 86400
	});
}

export function endSession(cookies: Cookies) {
	const id = cookies.get(SESSION_COOKIE);
	if (id) db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export function getSessionUser(sessionId: string | undefined, cookies?: Cookies, secure = false): SessionUser | null {
	if (!sessionId) return null;
	const row = db
		.prepare(
			`SELECT u.id, u.name, u.username, u.household_id AS householdId, s.expires_at AS expiresAt
			 FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`
		)
		.get(sessionId) as (SessionUser & { expiresAt: number }) | undefined;
	if (!row) return null;
	if (row.expiresAt < Date.now()) {
		db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
		return null;
	}
	// Gleitende Verlängerung (DB + Cookie), damit man praktisch nie ausgeloggt wird.
	if (row.expiresAt - Date.now() < 300 * 86400_000) {
		db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').run(
			Date.now() + SESSION_DAYS * 86400_000,
			sessionId
		);
		cookies?.set(SESSION_COOKIE, sessionId, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure,
			maxAge: SESSION_DAYS * 86400
		});
	}
	return { id: row.id, name: row.name, username: row.username, householdId: row.householdId };
}

export function householdMembers(householdId: string) {
	return db
		.prepare('SELECT id, name, username FROM users WHERE household_id = ? ORDER BY created_at')
		.all(householdId) as { id: string; name: string; username: string }[];
}
