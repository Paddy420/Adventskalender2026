import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	deleteMealPlanEntry,
	getMealPlan,
	getSuggestedRecipes,
	getTodayStr,
	moveMealPlanEntry,
	saveMealPlanEntry,
	setMealPlanEntryCooked,
	shiftMealPlanDays
} from '#lib/server/mealplan.ts';

export const GET: RequestHandler = ({ locals, url }) => {
	const user = locals.user!;
	const start = url.searchParams.get('start') || getTodayStr();
	const days = Math.min(60, Math.max(1, parseInt(url.searchParams.get('days') || '10', 10)));

	if (url.searchParams.has('suggestions')) {
		return json({ suggestions: getSuggestedRecipes(user.householdId) });
	}

	const entries = getMealPlan(user.householdId, start, days);
	const suggestions = getSuggestedRecipes(user.householdId);
	return json({ entries, suggestions });
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body = await request.json().catch(() => null);
	if (!body) error(400, 'JSON Body erwartet');

	if (body.action === 'set-cooked') {
		if (!body.id) error(400, 'ID erforderlich');
		setMealPlanEntryCooked(user.householdId, body.id, !!body.cooked);
		return json({ ok: true });
	}

	if (body.action === 'shift') {
		if (!body.fromDateStr) error(400, 'fromDateStr erforderlich');
		const delta = typeof body.deltaDays === 'number' ? body.deltaDays : 1;
		shiftMealPlanDays(user.householdId, user.id, body.fromDateStr, delta, body.insertEntry);
		return json({ ok: true });
	}

	if (body.action === 'move') {
		if (!body.id || !body.targetDateStr) error(400, 'ID und targetDateStr erforderlich');
		const result = moveMealPlanEntry(user.householdId, body.id, body.targetDateStr);
		return json({ ok: true, shiftedCount: result.shiftedCount });
	}

	if (!body.dateStr) error(400, 'Datum erforderlich');

	const entry = saveMealPlanEntry(user.householdId, user.id, body);
	return json({ ok: true, entry });
};

export const DELETE: RequestHandler = async ({ request, locals, url }) => {
	const user = locals.user!;
	const id = url.searchParams.get('id') || (await request.json().catch(() => ({})))?.id;
	if (!id) error(400, 'ID erforderlich');

	deleteMealPlanEntry(user.householdId, id);
	return json({ ok: true });
};
