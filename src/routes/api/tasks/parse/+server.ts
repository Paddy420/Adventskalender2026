import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { aiEnabled, parseTaskFromAudio, parseTaskFromText, type TaskParseContext } from '#lib/server/ai.ts';
import { db } from '#lib/server/db.ts';

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

function buildParseContext(user?: { id: string; householdId: string; name: string } | null): TaskParseContext | undefined {
	if (!user) return undefined;
	try {
		const members = (
			db.prepare('SELECT name FROM users WHERE household_id = ? ORDER BY created_at ASC').all(user.householdId) as unknown as Array<{ name: string }>
		).map((u) => u.name);
		const categories = (
			db.prepare('SELECT name FROM task_categories WHERE household_id = ? ORDER BY sort_order ASC, created_at ASC').all(user.householdId) as unknown as Array<{ name: string }>
		).map((c) => c.name);
		return {
			currentUserName: user.name,
			members: members.length > 0 ? members : [user.name],
			categories: categories.length > 0 ? categories : undefined
		};
	} catch {
		return { currentUserName: user.name, members: [user.name] };
	}
}

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!aiEnabled()) {
		error(503, 'KI ist nicht konfiguriert');
	}

	const contentType = request.headers.get('content-type') ?? '';
	const parseCtx = buildParseContext(locals?.user);

	try {
		if (contentType.includes('application/json')) {
			const body = await request.json().catch(() => null);
			const text = body?.text;
			if (typeof text !== 'string' || !text.trim()) {
				error(400, 'text erwartet');
			}
			const task = await parseTaskFromText(text.trim().slice(0, 3000), undefined, parseCtx);
			return json({ task });
		}

		if (contentType.includes('multipart/form-data')) {
			const formData = await request.formData().catch(() => null);
			const file = formData?.get('audio');
			if (!file || !(file instanceof Blob)) {
				error(400, 'Keine Audiodatei gefunden');
			}
			const buf = Buffer.from(await file.arrayBuffer());
			if (!buf.length) {
				error(400, 'Aufnahme ist leer');
			}
			if (buf.length > MAX_AUDIO_BYTES) {
				error(413, 'Aufnahme zu lang');
			}
			const mime = file.type || 'audio/webm';
			const task = await parseTaskFromAudio(buf, mime, undefined, parseCtx);
			return json({ task });
		}

		// Direkter Audio-Stream / Binary
		const buf = Buffer.from(await request.arrayBuffer());
		if (!buf.length) {
			error(400, 'Keine Daten empfangen');
		}
		if (buf.length > MAX_AUDIO_BYTES) {
			error(413, 'Aufnahme zu lang');
		}
		const mime = contentType.split(';')[0] || 'audio/webm';
		const task = await parseTaskFromAudio(buf, mime, undefined, parseCtx);
		return json({ task });
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) {
			throw e;
		}
		console.error('KI-Aufgaben-Erkennung fehlgeschlagen:', e);
		error(502, 'KI-Aufgaben-Erkennung fehlgeschlagen');
	}
};
