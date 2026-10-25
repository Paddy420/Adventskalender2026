import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { updateTask, deleteTask, getTask } from '#lib/server/tasks.ts';

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	const user = locals.user!;
	const id = params.id;
	if (!id) error(400, 'Aufgaben-ID erforderlich');

	const body = await request.json().catch(() => null);
	if (!body) error(400, 'JSON-Body erforderlich');

	try {
		const task = updateTask(id, user.householdId, body);
		return json({ ok: true, task });
	} catch (e) {
		error(400, (e as Error).message || 'Konnte Aufgabe nicht aktualisieren');
	}
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
	const user = locals.user!;
	const id = params.id;
	if (!id) error(400, 'Aufgaben-ID erforderlich');

	try {
		deleteTask(id, user.householdId);
		return json({ ok: true });
	} catch (e) {
		error(400, (e as Error).message || 'Konnte Aufgabe nicht löschen');
	}
};
