import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	listCategories,
	createCategory,
	updateCategory,
	deleteCategory
} from '#lib/server/tasks.ts';

export const GET: RequestHandler = ({ locals }) => {
	const user = locals.user!;
	const categories = listCategories(user.householdId);
	return json({ categories });
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body = await request.json().catch(() => null);
	if (!body) error(400, 'JSON-Body erforderlich');

	const { name, icon } = body;
	if (!name || typeof name !== 'string' || !name.trim()) {
		error(400, 'Name der Kategorie ist erforderlich');
	}

	try {
		const category = createCategory(user.householdId, name, icon || 'check-square');
		return json({ ok: true, category }, { status: 201 });
	} catch (e) {
		error(400, (e as Error).message || 'Konnte Kategorie nicht erstellen');
	}
};

export const PATCH: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body = await request.json().catch(() => null);
	if (!body) error(400, 'JSON-Body erforderlich');

	const { id, name, icon, sortOrder } = body;
	if (!id) error(400, 'Kategorie-ID erforderlich');

	try {
		const category = updateCategory(id, user.householdId, { name, icon, sortOrder });
		return json({ ok: true, category });
	} catch (e) {
		error(400, (e as Error).message || 'Konnte Kategorie nicht aktualisieren');
	}
};

export const DELETE: RequestHandler = async ({ request, locals, url }) => {
	const user = locals.user!;
	const body = await request.json().catch(() => ({}));
	const id = url.searchParams.get('id') || body.id;
	const targetCategoryId = url.searchParams.get('targetCategoryId') || body.targetCategoryId;

	if (!id) error(400, 'Kategorie-ID erforderlich');

	try {
		deleteCategory(id, user.householdId, targetCategoryId);
		return json({ ok: true });
	} catch (e) {
		error(400, (e as Error).message || 'Konnte Kategorie nicht löschen');
	}
};
