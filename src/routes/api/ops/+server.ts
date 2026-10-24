import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { applyOps, getState } from '#lib/server/list.ts';
import type { Op } from '#lib/types.ts';

export const POST: RequestHandler = async ({ request, locals }) => {
	const body = await request.json().catch(() => null);
	if (!body || !Array.isArray(body.ops) || body.ops.length > 500) error(400, 'ops erwartet');
	const user = locals.user!;
	applyOps(user.householdId, user.id, body.ops as Op[]);
	return json(getState(user.householdId));
};
