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
	return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
}

export function addDaysToStr(dateStr: string, days: number): string {
	const [y, m, d] = dateStr.split('-').map(Number);
	const date = new Date(Date.UTC(y, m - 1, d + days));
	return date.toISOString().slice(0, 10);
}

export function syncRecipeLastCooked(householdId: string, recipeId: string): void {
	const today = getTodayStr();
	const row = db
		.prepare(
			`SELECT date_str FROM meal_plan_entries
			 WHERE household_id = ? AND recipe_id = ? AND cooked = 1 AND is_skipped = 0 AND date_str < ?
			 ORDER BY date_str DESC LIMIT 1`
		)
		.get(householdId, recipeId, today) as { date_str: string } | undefined;

	let lastCookedTs: number | null = null;
	if (row) {
		const [y, m, d] = row.date_str.split('-').map(Number);
		lastCookedTs = new Date(y, m - 1, d, 20, 0, 0).getTime();
	}

	const countRow = db
		.prepare(
			`SELECT COUNT(*) AS c FROM meal_plan_entries
			 WHERE household_id = ? AND recipe_id = ? AND cooked = 1 AND is_skipped = 0`
		)
		.get(householdId, recipeId) as { c: number } | undefined;

	const cookedCount = countRow?.c ?? (lastCookedTs ? 1 : 0);

	db.prepare(
		'UPDATE recipes SET last_cooked_at = ?, cooked_count = ?, updated_at = ? WHERE id = ? AND household_id = ?'
	).run(lastCookedTs, cookedCount, Date.now(), recipeId, householdId);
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

	const now = Date.now();
	db.exec('BEGIN');
	try {
		const updateEntry = db.prepare('UPDATE meal_plan_entries SET cooked = 1, updated_at = ? WHERE id = ?');
		const updateRecipe = db.prepare(
			`UPDATE recipes SET 
				last_cooked_at = MAX(COALESCE(last_cooked_at, 0), ?), 
				cooked_count = cooked_count + 1, 
				updated_at = ? 
			WHERE id = ? AND household_id = ?`
		);
		for (const r of pastRows) {
			updateEntry.run(now, r.id);
			if (r.recipe_id) {
				const [y, m, d] = r.date_str.split('-').map(Number);
				const cookedDate = new Date(y, m - 1, d, 20, 0, 0).getTime();
				updateRecipe.run(cookedDate, now, r.recipe_id, householdId);
			}
		}
		db.exec('COMMIT');
		publish(householdId, 'changed');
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

function upsertMealPlanEntryInternal(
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
): string {
	const now = Date.now();
	const id = data.id || randomUUID();
	const dateStr = data.dateStr;
	let title = data.title.trim().slice(0, 150);
	const recipeId = data.recipeId || null;

	if (recipeId) {
		const rec = getRecipe(householdId, recipeId);
		if (rec && !title) title = rec.title;
	}
	if (!title && (data.isSkipped || data.isLeftover)) title = 'Nicht kochen';
	if (!title) title = 'Geplantes Essen';

	const mealType = data.mealType || 'dinner';
	const isLeftover = data.isLeftover ? 1 : 0;
	const isSkipped = data.isSkipped ? 1 : 0;
	const note = (data.note ?? '').trim().slice(0, 500);

	const today = getTodayStr();
	const existing = id
		? (db.prepare('SELECT id, date_str, recipe_id, cooked FROM meal_plan_entries WHERE id = ? AND household_id = ?').get(id, householdId) as
				| { id: string; date_str: string; recipe_id?: string | null; cooked: number }
				| undefined)
		: undefined;

	const isPastDate = dateStr < today;
	const cooked = isPastDate && !isSkipped ? 1 : 0;

	db.prepare(
		`INSERT INTO meal_plan_entries (
			id, household_id, date_str, meal_type, title, recipe_id,
			is_leftover, is_skipped, note, cooked, created_by, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			date_str = excluded.date_str,
			meal_type = excluded.meal_type,
			title = excluded.title,
			recipe_id = excluded.recipe_id,
			is_leftover = excluded.is_leftover,
			is_skipped = excluded.is_skipped,
			note = excluded.note,
			cooked = excluded.cooked,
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
		cooked,
		userId,
		now,
		now
	);

	if (existing && existing.date_str < today && (!isPastDate || existing.recipe_id !== recipeId)) {
		if (existing.recipe_id) syncRecipeLastCooked(householdId, existing.recipe_id);
	}
	if (isPastDate && recipeId && !isSkipped) {
		syncRecipeLastCooked(householdId, recipeId);
	}

	return id;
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
	const id = upsertMealPlanEntryInternal(householdId, userId, data);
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

	if (row.recipe_id) {
		syncRecipeLastCooked(householdId, row.recipe_id);
	}

	publish(householdId, 'changed');
}

export function deleteMealPlanEntry(householdId: string, id: string): void {
	const current = db
		.prepare('SELECT recipe_id, date_str FROM meal_plan_entries WHERE id = ? AND household_id = ?')
		.get(id, householdId) as { recipe_id?: string | null; date_str: string } | undefined;

	db.prepare('DELETE FROM meal_plan_entries WHERE id = ? AND household_id = ?').run(id, householdId);

	if (current?.recipe_id && current.date_str < getTodayStr()) {
		syncRecipeLastCooked(householdId, current.recipe_id);
	}

	publish(householdId, 'changed');
}

export function shiftMealPlanDays(
	householdId: string,
	userId: string,
	fromDateStr: string,
	deltaDays: number = 1,
	insertEntry?: {
		title?: string;
		recipeId?: string | null;
		isLeftover?: boolean;
		isSkipped?: boolean;
		mealType?: 'dinner' | 'lunch' | 'any';
		note?: string;
	}
): void {
	const order = deltaDays > 0 ? 'DESC' : 'ASC';
	const rows = db
		.prepare(
			`SELECT id, date_str FROM meal_plan_entries
			 WHERE household_id = ? AND date_str >= ?
			 ORDER BY date_str ${order}, created_at ${order}`
		)
		.all(householdId, fromDateStr) as unknown as { id: string; date_str: string }[];

	const now = Date.now();
	db.exec('BEGIN');
	try {
		const updateStmt = db.prepare('UPDATE meal_plan_entries SET date_str = ?, updated_at = ? WHERE id = ?');
		for (const r of rows) {
			const nextDate = addDaysToStr(r.date_str, deltaDays);
			updateStmt.run(nextDate, now, r.id);
		}

		if (insertEntry) {
			upsertMealPlanEntryInternal(householdId, userId, {
				...insertEntry,
				dateStr: fromDateStr,
				title: insertEntry.title || ''
			});
		}

		db.exec('COMMIT');
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}

	publish(householdId, 'changed');
}

export function moveMealPlanEntry(
	householdId: string,
	id: string,
	targetDateStr: string
): { shiftedCount: number } {
	const current = db
		.prepare('SELECT id, date_str, recipe_id, cooked FROM meal_plan_entries WHERE id = ? AND household_id = ?')
		.get(id, householdId) as { id: string; date_str: string; recipe_id?: string | null; cooked: number } | undefined;

	if (!current || current.date_str === targetDateStr) {
		return { shiftedCount: 0 };
	}

	const today = getTodayStr();
	const targetIsPast = targetDateStr < today;
	const targetCooked = targetIsPast ? 1 : 0;

	// Prüfen, ob der Zieltag bereits Mahlzeiten hat
	const targetMeals = db
		.prepare('SELECT id FROM meal_plan_entries WHERE household_id = ? AND date_str = ? AND id != ?')
		.all(householdId, targetDateStr, id) as { id: string }[];

	const now = Date.now();
	db.exec('BEGIN');
	try {
		let shiftedCount = 0;
		if (targetMeals.length > 0) {
			// Alle Mahlzeiten ab dem Zieltag um 1 Tag nach hinten verschieben (von hinten nach vorne)
			const subsequent = db
				.prepare(
					`SELECT id, date_str, cooked FROM meal_plan_entries
					 WHERE household_id = ? AND date_str >= ? AND id != ?
					 ORDER BY date_str DESC, created_at DESC`
				)
				.all(householdId, targetDateStr, id) as { id: string; date_str: string; cooked: number }[];

			const updateDateStmt = db.prepare(
				'UPDATE meal_plan_entries SET date_str = ?, cooked = ?, updated_at = ? WHERE id = ?'
			);

			for (const row of subsequent) {
				const nextDate = addDaysToStr(row.date_str, 1);
				const nextCooked = nextDate < today ? 1 : 0;
				updateDateStmt.run(nextDate, nextCooked, now, row.id);
				shiftedCount++;
			}
		}

		// Jetzt die bewegte Mahlzeit auf das Zieldatum setzen
		db.prepare(
			'UPDATE meal_plan_entries SET date_str = ?, cooked = ?, updated_at = ? WHERE id = ? AND household_id = ?'
		).run(targetDateStr, targetCooked, now, id, householdId);

		// Falls der Eintrag vorher in der Vergangenheit lag und nun auf heute/Zukunft verschoben wurde:
		if (current.date_str < today && !targetIsPast && current.recipe_id) {
			syncRecipeLastCooked(householdId, current.recipe_id);
		} else if (targetIsPast && current.recipe_id) {
			syncRecipeLastCooked(householdId, current.recipe_id);
		}

		db.exec('COMMIT');
		publish(householdId, 'changed');
		return { shiftedCount };
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}
}

export function getSuggestedRecipes(householdId: string, limit = 10): Recipe[] {
	const all = listRecipes(householdId);
	if (!all.length) return [];

	const now = Date.now();
	const dayMs = 86400_000;

	// Smarte Empfehlung: Rezepte, die gerne & oft gekocht wurden, aber deren Zubereitung möglichst lange her ist.
	// - Vor 1-2 Tagen: harter Ausschluss / ganz nach unten
	// - Vor 3-4 Tagen: starker Abzug
	// - Vor 5-7 Tagen: leichter Abzug
	// - Ab 8 Tagen: Beliebtheits-Bonus (cookedCount) + Zeit-Bonus
	// - Noch nie gekocht: Solider Basiswert (ca. Rang eines 1-2x bewährten Rezepts vor 3-4 Wochen)
	return all
		.slice()
		.sort((a, b) => {
			const score = (r: Recipe) => {
				const count = r.cookedCount ?? 0;
				if (!r.lastCookedAt) {
					return 35;
				}
				const daysAgo = Math.max(0, Math.floor((now - r.lastCookedAt) / dayMs));
				if (daysAgo <= 2) return -1000;
				if (daysAgo <= 4) return -200;
				if (daysAgo <= 7) return -20;
				return count * 15 + Math.min(daysAgo, 60);
			};
			return score(b) - score(a);
		})
		.slice(0, limit);
}
