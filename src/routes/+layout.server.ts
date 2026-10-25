import type { LayoutServerLoad } from './$types';
import { aiEnabled } from '#lib/server/ai.ts';

export const load: LayoutServerLoad = ({ locals }) => {
	return {
		user: locals.user ? { id: locals.user.id, name: locals.user.name, householdId: locals.user.householdId } : null,
		aiEnabled: aiEnabled()
	};
};
