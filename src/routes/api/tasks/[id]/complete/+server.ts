import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { completeTask } from '#lib/server/tasks.ts';

export const POST: RequestHandler = async ({ params, locals }) => {
	const user = locals.user!;
	const id = params.id;
	if (!id) error(400, 'Aufgaben-ID erforderlich');

	try {
		const task = completeTask(id, user.householdId, user.id);
		return json({ ok: true, task });
	} catch (e) {
		error(400, (e as Error).message || 'Konnte Aufgabe nicht als erledigt markieren');
	}
};
