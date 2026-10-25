import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { listTasks, listCategories, listCompletedTasks, createTask } from '#lib/server/tasks.ts';

export const GET: RequestHandler = ({ locals, url }) => {
	const user = locals.user!;
	const tasks = listTasks(user.householdId);
	const categories = listCategories(user.householdId);

	const includeCompleted =
		url.searchParams.get('completed') === 'true' ||
		url.searchParams.get('status') === 'completed';

	if (includeCompleted) {
		const limitParam = parseInt(url.searchParams.get('limit') || '50', 10);
		const limit = isNaN(limitParam) ? 50 : limitParam;
		const completed = listCompletedTasks(user.householdId, limit);
		return json({ tasks, categories, completed });
	}

	return json({ tasks, categories });
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body = await request.json().catch(() => null);
	if (!body) error(400, 'JSON-Body erforderlich');

	try {
		const task = createTask(user.householdId, {
			...body,
			createdBy: user.id
		});
		return json({ ok: true, task }, { status: 201 });
	} catch (e) {
		error(400, (e as Error).message || 'Konnte Aufgabe nicht erstellen');
	}
};
