import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getState, hideProduct, toggleProductStaple, upsertProduct } from '#lib/server/list.ts';

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body = await request.json().catch(() => null);
	if (!body || typeof body.name !== 'string') error(400, 'name erforderlich');

	if (body.action === 'toggle-staple') {
		const isStaple = toggleProductStaple(user.householdId, body.name);
		return json({ ok: true, isStaple, state: getState(user.householdId) });
	}

	upsertProduct(user.householdId, {
		name: body.name,
		originalName: typeof body.originalName === 'string' ? body.originalName : undefined,
		category: body.category,
		isStaple: body.isStaple !== undefined ? !!body.isStaple : true,
		intervalDays: body.intervalDays !== undefined ? Number(body.intervalDays) || null : null,
		defaultQty: body.defaultQty
	});

	return json({ ok: true, state: getState(user.householdId) });
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body = await request.json().catch(() => null);
	if (!body || typeof body.name !== 'string') error(400, 'name erforderlich');

	hideProduct(user.householdId, body.name);
	return json({ ok: true, state: getState(user.householdId) });
};
