import type { PageServerLoad } from './$types';
import { getMealPlan, getSuggestedRecipes, getTodayStr } from '#lib/server/mealplan.ts';
import { listRecipes } from '#lib/server/recipes.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = locals.user!;
	const start = url.searchParams.get('start') || getTodayStr();
	const days = Math.min(30, Math.max(1, parseInt(url.searchParams.get('days') || '10', 10)));

	const entries = getMealPlan(user.householdId, start, days);
	const suggestions = getSuggestedRecipes(user.householdId, 5);
	const allRecipes = listRecipes(user.householdId);

	return {
		user: { id: user.id, name: user.name },
		start,
		days,
		entries,
		suggestions,
		recipes: allRecipes.map((r) => ({
			id: r.id,
			title: r.title,
			prepTime: r.prepTimeMinutes,
			tags: r.tags || [],
			lastCookedAt: r.lastCookedAt
		}))
	};
};
