import type { PageServerLoad } from './$types';
import { householdMembers } from '#lib/server/auth.ts';
import { aiEnabled } from '#lib/server/ai.ts';

export const load: PageServerLoad = ({ locals }) => {
	const user = locals.user!;
	return {
		user: { id: user.id, name: user.name },
		members: householdMembers(user.householdId).map((m) => ({ id: m.id, name: m.name })),
		aiEnabled: aiEnabled()
	};
};
