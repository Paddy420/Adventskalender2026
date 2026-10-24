import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	deleteRecipe,
	getRecipe,
	listRecipes,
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
	const body = await request.json().catch(() => null);
	if (!body) error(400, 'JSON Body erwartet');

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
