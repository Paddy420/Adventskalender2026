import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { undoLastAction } from '#lib/server/assistant-actions.ts';

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user;
	if (!user) {
		error(401, 'Nicht autorisiert');
	}

	const body = await request.json().catch(() => ({}));
	const result = undoLastAction(user.householdId, body.undoId);

	if (!result.ok) {
		return json({ error: result.summary }, { status: 400 });
	}

	return json({ ok: true, summary: result.summary });
};
