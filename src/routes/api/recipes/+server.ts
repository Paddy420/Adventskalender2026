import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	deleteRecipe,
	getRecipe,
	listRecipes,
	parseRecipeFromAudio,
	parseRecipeFromImage,
	parseRecipeFromImages,
	parseRecipeFromText,
	parseRecipeFromUrl,
	recordRecipeCooked,
	saveRecipe,
	updateRecipeNotes
} from '#lib/server/recipes.ts';

export const GET: RequestHandler = ({ locals, url }) => {
	const user = locals.user!;
	const id = url.searchParams.get('id');
	if (id) {
		const rec = getRecipe(user.householdId, id);
		if (!rec) error(404, 'Rezept nicht gefunden');
		return json(rec);
	}

	const q = url.searchParams.get('q') || '';
	const tag = url.searchParams.get('tag') || '';
	return json({ recipes: listRecipes(user.householdId, q, tag) });
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const contentType = request.headers.get('content-type') || '';

	// Audio-Upload direkt parsen
	if (contentType.startsWith('audio/')) {
		const buf = Buffer.from(await request.arrayBuffer());
		if (!buf.length) error(400, 'Keine Aufnahme');
		try {
			const mime = contentType.split(';')[0] || 'audio/webm';
			const parsed = await parseRecipeFromAudio(buf, mime);
			return json({ ok: true, recipe: parsed });
		} catch (e) {
			error(422, (e as Error).message || 'Konnte Audio-Rezept nicht verarbeiten');
		}
	}

	// Foto / Bild-Upload direkt parsen (mehrere Screenshots oder einzelnes Bild via Multipart)
	if (contentType.includes('multipart/form-data')) {
		const formData = await request.formData();
		const imageFiles = [
			...formData.getAll('images'),
			...formData.getAll('files'),
			...formData.getAll('file'),
			...formData.getAll('image')
		].filter((f): f is File => f instanceof File && f.size > 0);

		if (!imageFiles.length) error(400, 'Keine Bilder empfangen');

		try {
			const images = await Promise.all(
				imageFiles.map(async (file) => ({
					buffer: Buffer.from(await file.arrayBuffer()),
					mimeType: file.type || 'image/jpeg'
				}))
			);
			const parsed = await parseRecipeFromImages(images);
			return json({ ok: true, recipe: parsed });
		} catch (e) {
			error(422, (e as Error).message || 'Konnte Screenshots nicht analysieren');
		}
	}

	// Foto / Bild-Upload direkt parsen (Fallback für Raw Binary)
	if (contentType.startsWith('image/')) {
		const buf = Buffer.from(await request.arrayBuffer());
		if (!buf.length) error(400, 'Kein Bild empfangen');
		try {
			const mime = contentType.split(';')[0] || 'image/jpeg';
			const parsed = await parseRecipeFromImages([{ buffer: buf, mimeType: mime }]);
			return json({ ok: true, recipe: parsed });
		} catch (e) {
			error(422, (e as Error).message || 'Konnte Bild nicht analysieren');
		}
	}

	const body = await request.json().catch(() => null);
	if (!body) error(400, 'JSON Body erwartet');

	if (body.action === 'parse-images' && Array.isArray(body.images)) {
		const images = body.images
			.filter((img: { data?: string; mimeType?: string }) => typeof img?.data === 'string' && img.data.length > 0)
			.map((img: { data: string; mimeType?: string }) => ({
				buffer: Buffer.from(img.data, 'base64'),
				mimeType: img.mimeType || 'image/jpeg'
			}));
		if (!images.length) error(400, 'Keine Bilder übergeben');
		try {
			const parsed = await parseRecipeFromImages(images);
			return json({ ok: true, recipe: parsed });
		} catch (e) {
			error(422, (e as Error).message || 'Konnte Bilder nicht analysieren');
		}
	}

	if (body.action === 'import-url') {
		const urlStr = String(body.url ?? '').trim();
		if (!urlStr.startsWith('http://') && !urlStr.startsWith('https://')) {
			error(400, 'Gültige URL erforderlich');
		}
		try {
			const parsed = await parseRecipeFromUrl(urlStr);
			return json({ ok: true, recipe: parsed });
		} catch (e) {
			error(422, (e as Error).message || 'Konnte Rezept nicht aus URL extrahieren');
		}
	}

	if (body.action === 'parse-text') {
		const text = String(body.text ?? '').trim();
		if (!text) error(400, 'Text erforderlich');
		try {
			const parsed = await parseRecipeFromText(text);
			return json({ ok: true, recipe: parsed });
		} catch (e) {
			error(422, (e as Error).message || 'Konnte Rezept nicht verarbeiten');
		}
	}

	if (body.action === 'cooked') {
		if (!body.id) error(400, 'Rezept-ID erforderlich');
		recordRecipeCooked(user.householdId, body.id);
		return json({ ok: true });
	}

	if (body.action === 'update-notes') {
		if (!body.id) error(400, 'Rezept-ID erforderlich');
		updateRecipeNotes(user.householdId, body.id, String(body.notes ?? ''));
		return json({ ok: true });
	}

	// Normales Speichern eines Rezepts
	if (!body.title || !String(body.title).trim()) {
		error(400, 'Rezept-Titel erforderlich');
	}

	const recipe = saveRecipe(user.householdId, user.id, body);
	return json({ ok: true, recipe });
};

export const DELETE: RequestHandler = async ({ request, locals, url }) => {
	const user = locals.user!;
	const id = url.searchParams.get('id') || (await request.json().catch(() => ({})))?.id;
	if (!id) error(400, 'ID erforderlich');

	deleteRecipe(user.householdId, id);
	return json({ ok: true });
};
