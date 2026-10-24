import { randomUUID } from 'node:crypto';
import { db } from './db.ts';
import { publish } from './events.ts';
import { getRecipe, listRecipes, recordRecipeCooked } from './recipes.ts';
import type { MealPlanEntry, Recipe } from '#lib/types.ts';

interface MealPlanRow {
	id: string;
	household_id: string;
	date_str: string;
	meal_type: 'dinner' | 'lunch' | 'any';
	title: string;
	recipe_id: string | null;
	is_leftover: number;
	is_skipped: number;
	note: string;
	cooked: number;
	created_by: string | null;
	created_at: number;
	updated_at: number;
}

function toEntry(r: MealPlanRow, householdId: string): MealPlanEntry {
	const recipe = r.recipe_id ? getRecipe(householdId, r.recipe_id) : null;
	return {
		id: r.id,
		householdId: r.household_id,
		dateStr: r.date_str,
		mealType: r.meal_type,
		title: r.title,
		recipeId: r.recipe_id,
		recipe: recipe
			? {
					id: recipe.id,
					title: recipe.title,
					ingredients: recipe.ingredients
			  }
			: null,
		isLeftover: !!r.is_leftover,
		isSkipped: !!r.is_skipped,
		note: r.note,
		cooked: !!r.cooked,
		createdBy: r.created_by,
		createdAt: r.created_at,
		updatedAt: r.updated_at
	};
}

export function getTodayStr(): string {
	const d = new Date();
	const year = d.getFullYear();
	const month = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

export function addDaysToStr(dateStr: string, days: number): string {
	const [y, m, d] = dateStr.split('-').map(Number);
	const date = new Date(y, m - 1, d);
	date.setDate(date.getDate() + days);
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

export function autoMarkPastDays(householdId: string): void {
	const today = getTodayStr();
	const pastRows = db
		.prepare(
			`SELECT * FROM meal_plan_entries
			 WHERE household_id = ? AND date_str < ? AND cooked = 0 AND is_skipped = 0`
		)
		.all(householdId, today) as unknown as MealPlanRow[];

	if (!pastRows.length) return;

	db.exec('BEGIN');
	try {
		for (const r of pastRows) {
			db.prepare('UPDATE meal_plan_entries SET cooked = 1, updated_at = ? WHERE id = ?').run(
				Date.now(),
				r.id
			);
			if (r.recipe_id) {
				const [y, m, d] = r.date_str.split('-').map(Number);
				const cookedDate = new Date(y, m - 1, d, 20, 0, 0).getTime();
				recordRecipeCooked(householdId, r.recipe_id, cookedDate);
			}
		}
		db.exec('COMMIT');
	} catch (e) {
		db.exec('ROLLBACK');
		console.error('Fehler bei autoMarkPastDays:', e);
	}
}

export function getMealPlan(
	householdId: string,
	startDateStr = getTodayStr(),
	daysCount = 7
): MealPlanEntry[] {
	autoMarkPastDays(householdId);

	const endDateStr = addDaysToStr(startDateStr, daysCount - 1);
	const rows = db
		.prepare(
			`SELECT * FROM meal_plan_entries
			 WHERE household_id = ? AND date_str >= ? AND date_str <= ?
			 ORDER BY date_str ASC, meal_type DESC, created_at ASC`
		)
		.all(householdId, startDateStr, endDateStr) as unknown as MealPlanRow[];

	return rows.map((r) => toEntry(r, householdId));
}

export function saveMealPlanEntry(
	householdId: string,
	userId: string,
	data: {
		id?: string;
		dateStr: string;
		title: string;
		recipeId?: string | null;
		mealType?: 'dinner' | 'lunch' | 'any';
		isLeftover?: boolean;
		isSkipped?: boolean;
		note?: string;
	}
): MealPlanEntry {
	const now = Date.now();
	const id = data.id || randomUUID();
	const dateStr = data.dateStr;
	let title = data.title.trim().slice(0, 150);
	let recipeId = data.recipeId || null;

	if (recipeId) {
		const rec = getRecipe(householdId, recipeId);
		if (rec && !title) title = rec.title;
	}
	if (!title && data.isSkipped) title = 'Auswärts / Kein Kochen';
	if (!title) title = 'Geplantes Essen';

	const mealType = data.mealType || 'dinner';
	const isLeftover = data.isLeftover ? 1 : 0;
	const isSkipped = data.isSkipped ? 1 : 0;
	const note = (data.note ?? '').trim().slice(0, 500);

	db.prepare(
		`INSERT INTO meal_plan_entries (
			id, household_id, date_str, meal_type, title, recipe_id,
			is_leftover, is_skipped, note, cooked, created_by, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			date_str = excluded.date_str,
			meal_type = excluded.meal_type,
			title = excluded.title,
			recipe_id = excluded.recipe_id,
			is_leftover = excluded.is_leftover,
			is_skipped = excluded.is_skipped,
			note = excluded.note,
			updated_at = excluded.updated_at
		WHERE meal_plan_entries.household_id = excluded.household_id`
	).run(
		id,
		householdId,
		dateStr,
		mealType,
		title,
		recipeId,
		isLeftover,
		isSkipped,
		note,
		userId,
		now,
		now
	);

	publish(householdId, 'changed');
	const row = db.prepare('SELECT * FROM meal_plan_entries WHERE id = ?').get(id) as unknown as MealPlanRow;
	return toEntry(row, householdId);
}

export function setMealPlanEntryCooked(householdId: string, id: string, cooked: boolean): void {
	const row = db.prepare('SELECT * FROM meal_plan_entries WHERE id = ? AND household_id = ?').get(id, householdId) as
		| MealPlanRow
		| undefined;
	if (!row) return;

	db.prepare('UPDATE meal_plan_entries SET cooked = ?, updated_at = ? WHERE id = ?').run(
		cooked ? 1 : 0,
		Date.now(),
		id
	);

	if (cooked && row.recipe_id) {
		recordRecipeCooked(householdId, row.recipe_id);
	}

	publish(householdId, 'changed');
}

export function deleteMealPlanEntry(householdId: string, id: string): void {
	db.prepare('DELETE FROM meal_plan_entries WHERE id = ? AND household_id = ?').run(id, householdId);
	publish(householdId, 'changed');
}

export function getSuggestedRecipes(householdId: string, limit = 5): Recipe[] {
	const all = listRecipes(householdId);
	if (!all.length) return [];

	// Nach am längsten nicht gekocht (oder nie gekocht) sortieren
	return all
		.sort((a, b) => {
			if (!a.lastCookedAt && !b.lastCookedAt) return 0;
			if (!a.lastCookedAt) return -1;
			if (!b.lastCookedAt) return 1;
			return a.lastCookedAt - b.lastCookedAt;
		})
		.slice(0, limit);
}
