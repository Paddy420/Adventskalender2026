import type { LayoutServerLoad } from './$types';
import { aiEnabled } from '#lib/server/ai.ts';
import { countDueTasks } from '#lib/server/tasks.ts';

export const load: LayoutServerLoad = ({ locals }) => {
	const user = locals.user ? { id: locals.user.id, name: locals.user.name, householdId: locals.user.householdId } : null;
	const tasksDueCount = user ? countDueTasks(user.householdId) : 0;

	return {
		user,
		aiEnabled: aiEnabled(),
		tasksDueCount
	};
};
