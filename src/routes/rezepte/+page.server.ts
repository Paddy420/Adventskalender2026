import type { PageServerLoad } from './$types';
import { listRecipes } from '#lib/server/recipes.ts';
import { aiEnabled } from '#lib/server/ai.ts';

export const load: PageServerLoad = ({ locals }) => {
	const user = locals.user!;
	const recipes = listRecipes(user.householdId);

	// Alle eindeutigen Tags sammeln
	const tagSet = new Set<string>();
	for (const r of recipes) {
		for (const t of r.tags) tagSet.add(t);
	}

	return {
		user: { id: user.id, name: user.name },
		recipes,
		tags: Array.from(tagSet).sort(),
		aiEnabled: aiEnabled()
	};
};
