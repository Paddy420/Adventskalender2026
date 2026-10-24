import type { PageServerLoad } from './$types';
import { addDaysToStr, getMealPlan, getSuggestedRecipes, getTodayStr } from '#lib/server/mealplan.ts';
import { listRecipes } from '#lib/server/recipes.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = locals.user!;
	const today = getTodayStr();
	// Always preload 7 days into the past and 14 days into the future (21 days total)
	// so expanding past days is instantaneous
	const customStart = url.searchParams.get('start');
	const start = customStart || addDaysToStr(today, -7);
	const days = Math.min(60, Math.max(1, parseInt(url.searchParams.get('days') || '21', 10)));

	const entries = getMealPlan(user.householdId, start, days);
	const suggestions = getSuggestedRecipes(user.householdId, 5);
	const allRecipes = listRecipes(user.householdId);

	return {
		user: { id: user.id, name: user.name },
		today,
		start: today,
		days: 10,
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
