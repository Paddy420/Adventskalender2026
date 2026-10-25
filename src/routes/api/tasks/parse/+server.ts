import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { aiEnabled, parseTaskFromAudio, parseTaskFromText } from '#lib/server/ai.ts';

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

export const POST: RequestHandler = async ({ request }) => {
	if (!aiEnabled()) {
		error(503, 'KI ist nicht konfiguriert');
	}

	const contentType = request.headers.get('content-type') ?? '';

	try {
		if (contentType.includes('application/json')) {
			const body = await request.json().catch(() => null);
			const text = body?.text;
			if (typeof text !== 'string' || !text.trim()) {
				error(400, 'text erwartet');
			}
			const task = await parseTaskFromText(text.trim().slice(0, 3000));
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
			const task = await parseTaskFromAudio(buf, mime);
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
		const task = await parseTaskFromAudio(buf, mime);
		return json({ task });
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) {
			throw e;
		}
		console.error('KI-Aufgaben-Erkennung fehlgeschlagen:', e);
		error(502, 'KI-Aufgaben-Erkennung fehlgeschlagen');
	}
};
