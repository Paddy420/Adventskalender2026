import type { PageServerLoad } from './$types';
import { ensureDefaultCategories, listCategories, listTasks, listCompletedTasks } from '#lib/server/tasks.ts';
import { householdMembers } from '#lib/server/auth.ts';
import { aiEnabled } from '#lib/server/ai.ts';

export const load: PageServerLoad = ({ locals }) => {
	const user = locals.user!;
	ensureDefaultCategories(user.householdId);

	const categories = listCategories(user.householdId);
	const tasks = listTasks(user.householdId);
	const completed = listCompletedTasks(user.householdId, 40);
	const members = householdMembers(user.householdId).map((m) => ({ id: m.id, name: m.name }));

	return {
		user: { id: user.id, name: user.name, householdId: user.householdId },
		categories,
		tasks,
		completed,
		members,
		aiEnabled: aiEnabled()
	};
};
