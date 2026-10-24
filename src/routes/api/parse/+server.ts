import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { aiEnabled, extractFromAudio, extractFromText } from '#lib/server/ai.ts';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

/** Nimmt Audio (Body) oder Text (JSON) entgegen und liefert erkannte Artikel. */
export const POST: RequestHandler = async ({ request }) => {
	if (!aiEnabled()) error(503, 'KI ist nicht konfiguriert');
	const type = request.headers.get('content-type') ?? '';
	try {
		if (type.startsWith('application/json')) {
			const { text } = await request.json();
			if (typeof text !== 'string' || !text.trim()) error(400, 'text erwartet');
			return json({ items: await extractFromText(text.slice(0, 2000)) });
		}
		const buf = Buffer.from(await request.arrayBuffer());
		if (!buf.length) error(400, 'Keine Aufnahme');
		if (buf.length > MAX_AUDIO_BYTES) error(413, 'Aufnahme zu lang');
		const mime = type.split(';')[0] || 'audio/webm';
		return json({ items: await extractFromAudio(buf, mime) });
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) throw e;
		console.error('KI-Erkennung fehlgeschlagen:', e);
		error(502, 'KI-Erkennung fehlgeschlagen');
	}
};
