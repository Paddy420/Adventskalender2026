import { randomUUID } from 'node:crypto';
import { db } from './db.ts';
import { publish } from './events.ts';
import { getAiClient, aiModel } from './ai.ts';
import {
	getAssistantContext,
	buildAssistantSystemPrompt,
	type AssistantContext
} from './assistant-context.ts';
import { saveRecipe, listRecipes } from './recipes.ts';
import { lookupCategory } from './list.ts';
import {
	CATEGORY_IDS,
	DEFAULT_CATEGORY,
	guessCategory,
	isCategory,
	normalizeName
} from '#lib/categories.ts';
import type { RecipeIngredient } from '#lib/types.ts';
import type {
	AssistantApiResponse,
	AssistantCard,
	AssistantIngredientsCard,
	AssistantRescheduleCard,
	AssistantRecipeCard,
	DayChange,
	IngredientItem,
	RecipeDraft
} from '#lib/assistant-types.ts';

// ----------------- AI Intermediate Types -----------------

export interface AssistantMealPlanAction {
	summary?: string;
	shift?: {
		fromDateStr: string;
		deltaDays: number;
		insertEntryTitle?: string;
	};
	entries?: Array<{
		dateStr: string;
		title: string;
		recipeId?: string | null;
		isSkipped?: boolean;
		isLeftover?: boolean;
		note?: string;
	}>;
	deleteDates?: string[];
}

export interface AssistantShoppingAdd {
	name: string;
	qty?: string;
	category?: string;
}

export interface AssistantShoppingToggle {
	id?: string;
	name: string;
	checked: boolean;
}

export interface AssistantRecipeDraftInput {
	title: string;
	description?: string;
	servings?: number;
	prepTimeMinutes?: number | null;
	ingredients: RecipeIngredient[];
	instructions: string[];
	tags?: string[];
}

export interface AssistantIngredientsChecklistInput {
	recipeTitle: string;
	recipeId?: string | null;
	items: Array<{
		name: string;
		qty?: string;
		category?: string;
		checked?: boolean;
	}>;
}

export interface AssistantTaskCreateInput {
	title: string;
	categoryId?: string;
	categoryName?: string;
	dueDate?: string | null;
	assignedTo?: string | null;
	assignedToName?: string | null;
	recurrence?: {
		type: 'once' | 'sliding' | 'fixed' | 'seasonal';
		interval?: number | null;
		unit?: 'days' | 'weeks' | 'months' | 'years' | null;
		month?: number | null;
		day?: number | null;
	};
	notes?: string;
}

export interface AssistantTaskCompleteInput {
	id?: string;
	title?: string;
}

export interface AssistantTaskDeleteInput {
	id?: string;
	title?: string;
}

export interface AssistantTaskListInput {
	category?: string;
	dueStatus?: string;
}

export interface AssistantAiResult {
	reply: string;
	transcript?: string;
	mealplanReschedule?: AssistantMealPlanAction;
	shoppingAdd?: AssistantShoppingAdd[];
	shoppingToggle?: AssistantShoppingToggle[];
	recipeDraft?: AssistantRecipeDraftInput;
	ingredientsChecklist?: AssistantIngredientsChecklistInput;
	taskCreate?: AssistantTaskCreateInput[];
	taskComplete?: AssistantTaskCompleteInput[];
	taskDelete?: AssistantTaskDeleteInput[];
	taskList?: AssistantTaskListInput;
	create_task?: AssistantTaskCreateInput[];
	complete_task?: AssistantTaskCompleteInput[];
	delete_task?: AssistantTaskDeleteInput[];
	list_tasks?: AssistantTaskListInput;
}

interface MealPlanDbRow {
	id: string;
	household_id: string;
	date_str: string;
	meal_type: string;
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

export interface UndoSnapshotData {
	mealPlan?: {
		minDate: string;
		maxDate: string;
		originalEntries: MealPlanDbRow[];
	};
	shoppingList?: {
		insertedIds: string[];
		previousItems: Array<{
			id: string;
			checked: number;
			checked_at: number | null;
			updated_at: number;
		}>;
	};
	recipes?: {
		insertedIds: string[];
	};
	tasks?: {
		insertedIds?: string[];
		completedTasks?: Array<{
			taskId: string;
			completionId?: string;
			previousDueDate: string | null;
			previousCompleted: number;
			previousCompletedAt: number | null;
			previousCompletedBy: string | null;
		}>;
		deletedTasks?: Array<{
			taskId: string;
			previousDeleted: number;
		}>;
	};
}

// ----------------- JSON Schema für Gemini 3.8 Flash -----------------

export const ASSISTANT_RESPONSE_SCHEMA = {
	type: 'object',
	properties: {
		reply: {
			type: 'string',
			description: 'Freundliche, prägnante Bestätigung oder Antwort auf Deutsch für den Nutzer. Wird ggf. per Sprache vorgelesen.'
		},
		transcript: {
			type: 'string',
			description: 'Bei Spracheingabe (Audio): Der erkannte gesprochene Text auf Deutsch. Bei reiner Texteingabe leer lassen.'
		},
		mealplanReschedule: {
			type: 'object',
			description: 'Änderungen am Essensplan.',
			properties: {
				summary: { type: 'string', description: 'Kurze Beschreibung der Änderung (z. B. "Mittwoch Pizza, Donnerstag Lasagne, Freitag bei Freunden")' },
				shift: {
					type: 'object',
					description: 'Optionaler pauschaler Shift aller Tage ab fromDateStr um deltaDays',
					properties: {
						fromDateStr: { type: 'string' },
						deltaDays: { type: 'integer' },
						insertEntryTitle: { type: 'string' }
					},
					required: ['fromDateStr', 'deltaDays']
				},
				entries: {
					type: 'array',
					description: 'Geplante oder verschobene Mahlzeiten für konkrete Tage.',
					items: {
						type: 'object',
						properties: {
							dateStr: { type: 'string', description: 'YYYY-MM-DD' },
							title: { type: 'string', description: 'Titel des Gerichts oder Ereignisses' },
							recipeId: { type: 'string', description: 'Optionale Rezept-ID falls bekannt' },
							isSkipped: { type: 'boolean', description: 'true falls auswärts gegessen wird oder nicht gekocht wird' },
							isLeftover: { type: 'boolean', description: 'true bei Resten' },
							note: { type: 'string', description: 'Optionale Anmerkung' }
						},
						required: ['dateStr', 'title']
					}
				},
				deleteDates: {
					type: 'array',
					items: { type: 'string' },
					description: 'Tage (YYYY-MM-DD), deren Eintrag gelöscht werden soll'
				}
			}
		},
		shoppingAdd: {
			type: 'array',
			description: 'Artikel, die neu auf die Einkaufsliste gesetzt werden sollen.',
			items: {
				type: 'object',
				properties: {
					name: { type: 'string', description: 'Artikelname (z. B. "Milch", "Tomaten")' },
					qty: { type: 'string', description: 'Menge falls genannt' },
					category: { type: 'string', enum: CATEGORY_IDS, description: 'Passende Supermarkt-Warengruppe' }
				},
				required: ['name']
			}
		},
		shoppingToggle: {
			type: 'array',
			description: 'Artikel auf der Einkaufsliste als erledigt abhaken (checked=true) oder wieder aktivieren (checked=false).',
			items: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'ID des Artikels falls bekannt' },
					name: { type: 'string', description: 'Name des Artikels' },
					checked: { type: 'boolean', description: 'true = abgehakt/gekauft, false = unerledigt' }
				},
				required: ['name', 'checked']
			}
		},
		recipeDraft: {
			type: 'object',
			description: 'Strukturiertes Rezept falls der Nutzer ein Rezept diktiert oder vorschlägt.',
			properties: {
				title: { type: 'string' },
				description: { type: 'string' },
				servings: { type: 'integer' },
				prepTimeMinutes: { type: 'integer' },
				ingredients: {
					type: 'array',
					items: {
						type: 'object',
						properties: {
							name: { type: 'string' },
							qty: { type: 'string' },
							category: { type: 'string', enum: CATEGORY_IDS }
						},
						required: ['name']
					}
				},
				instructions: {
					type: 'array',
					items: { type: 'string' }
				},
				tags: {
					type: 'array',
					items: { type: 'string' }
				}
			},
			required: ['title', 'ingredients', 'instructions']
		},
		ingredientsChecklist: {
			type: 'object',
			description: 'Zutatenliste für ein geplantes oder angefragtes Gericht zur interaktiven Checklisten-Auswahl im Chat.',
			properties: {
				recipeTitle: { type: 'string' },
				recipeId: { type: 'string' },
				items: {
					type: 'array',
					items: {
						type: 'object',
						properties: {
							name: { type: 'string' },
							qty: { type: 'string' },
							category: { type: 'string', enum: CATEGORY_IDS },
							checked: { type: 'boolean' }
						},
						required: ['name']
					}
				}
			},
			required: ['recipeTitle', 'items']
		},
		taskCreate: {
			type: 'array',
			description: 'Neue Haushaltsaufgaben erstellen (create_task).',
			items: {
				type: 'object',
				properties: {
					title: { type: 'string', description: 'Titel der Aufgabe ohne Zeitangaben' },
					categoryName: { type: 'string', description: 'Name der Kategorie z. B. Haus & Haushalt, Garten, Auto, Finanzen & Papierkram, Allgemein' },
					categoryId: { type: 'string', description: 'Kategorie-ID falls bekannt' },
					dueDate: { type: 'string', description: 'Fälligkeitsdatum im Format YYYY-MM-DD oder null' },
					assignedToName: { type: 'string', description: 'Name des zugewiesenen Haushaltsmitglieds oder null' },
					assignedTo: { type: 'string', description: 'User-ID des zugewiesenen Haushaltsmitglieds oder null' },
					recurrence: {
						type: 'object',
						properties: {
							type: { type: 'string', enum: ['once', 'sliding', 'fixed', 'seasonal'] },
							interval: { type: 'integer' },
							unit: { type: 'string', enum: ['days', 'weeks', 'months', 'years'] },
							month: { type: 'integer' },
							day: { type: 'integer' }
						},
						required: ['type']
					},
					notes: { type: 'string', description: 'Optionale Notizen' }
				},
				required: ['title']
			}
		},
		taskComplete: {
			type: 'array',
			description: 'Aufgaben als erledigt markieren (complete_task).',
			items: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'ID der Aufgabe aus dem Kontext' },
					title: { type: 'string', description: 'Titel der Aufgabe' }
				}
			}
		},
		taskDelete: {
			type: 'array',
			description: 'Aufgaben löschen (delete_task).',
			items: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'ID der Aufgabe aus dem Kontext' },
					title: { type: 'string', description: 'Titel der Aufgabe' }
				}
			}
		}
	},
	required: ['reply']
};

// ----------------- Hilfsfunktionen -----------------

export function getOrCreateCategory(householdId: string, categoryNameOrId?: string): string {
	if (categoryNameOrId && categoryNameOrId.trim()) {
		const trimmed = categoryNameOrId.trim();
		const byId = db.prepare('SELECT id FROM task_categories WHERE household_id = ? AND id = ?').get(householdId, trimmed) as { id: string } | undefined;
		if (byId) return byId.id;

		const byName = db.prepare('SELECT id FROM task_categories WHERE household_id = ? AND LOWER(name) = LOWER(?)').get(householdId, trimmed) as { id: string } | undefined;
		if (byName) return byName.id;
	}

	const firstCat = db.prepare('SELECT id FROM task_categories WHERE household_id = ? ORDER BY sort_order ASC, created_at ASC LIMIT 1').get(householdId) as { id: string } | undefined;
	if (firstCat && (!categoryNameOrId || !categoryNameOrId.trim())) {
		return firstCat.id;
	}

	const catName = categoryNameOrId?.trim() || 'Allgemein';
	const catId = randomUUID();
	const count = (db.prepare('SELECT COUNT(*) as c FROM task_categories WHERE household_id = ?').get(householdId) as { c: number })?.c || 0;
	db.prepare(`
		INSERT INTO task_categories (id, household_id, name, icon, sort_order, created_at)
		VALUES (?, ?, ?, 'check-square', ?, ?)
	`).run(catId, householdId, catName, count, Date.now());
	return catId;
}

export function resolveUserId(householdId: string, assignedToOrName?: string | null): string | null {
	if (!assignedToOrName || !assignedToOrName.trim()) return null;
	const trimmed = assignedToOrName.trim();
	const byId = db.prepare('SELECT id FROM users WHERE household_id = ? AND id = ?').get(householdId, trimmed) as { id: string } | undefined;
	if (byId) return byId.id;

	const byName = db.prepare(
		'SELECT id FROM users WHERE household_id = ? AND (LOWER(name) = LOWER(?) OR LOWER(username) = LOWER(?))'
	).get(householdId, trimmed, trimmed) as { id: string } | undefined;
	if (byName) return byName.id;

	return null;
}

export function calculateNextDueDate(
	recurrenceType: 'once' | 'sliding' | 'fixed' | 'seasonal' | string,
	interval: number | null,
	unit: 'days' | 'weeks' | 'months' | 'years' | string | null,
	seasonalMonth: number | null,
	seasonalDay: number | null,
	baseDateStr?: string | null
): string | null {
	if (recurrenceType === 'once') return null;

	const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

	if (recurrenceType === 'seasonal') {
		const month = seasonalMonth ? Math.min(12, Math.max(1, seasonalMonth)) : 1;
		const day = seasonalDay ? Math.min(31, Math.max(1, seasonalDay)) : 1;
		const currentYear = parseInt(today.slice(0, 4), 10);
		const targetThisYear = `${currentYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
		if (targetThisYear > today) {
			return targetThisYear;
		}
		return `${currentYear + 1}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
	}

	const n = Math.max(1, interval || 1);
	const startStr = (recurrenceType === 'fixed' && baseDateStr) ? baseDateStr : today;
	const [y, m, d] = startStr.split('-').map(Number);
	const date = new Date(Date.UTC(y, m - 1, d));

	if (unit === 'days') {
		date.setUTCDate(date.getUTCDate() + n);
	} else if (unit === 'weeks') {
		date.setUTCDate(date.getUTCDate() + n * 7);
	} else if (unit === 'months') {
		date.setUTCMonth(date.getUTCMonth() + n);
	} else if (unit === 'years') {
		date.setUTCFullYear(date.getUTCFullYear() + n);
	} else {
		date.setUTCDate(date.getUTCDate() + n * 7);
	}

	const nextStr = date.toISOString().slice(0, 10);
	if (recurrenceType === 'fixed' && nextStr <= today) {
		return calculateNextDueDate(recurrenceType, interval, unit, seasonalMonth, seasonalDay, nextStr);
	}
	return nextStr;
}

export function executeTaskList(
	householdId: string,
	options?: { category?: string; dueStatus?: string }
): Array<{
	id: string;
	title: string;
	categoryName: string;
	dueDate: string | null;
	dueStatus: string;
	assignedUserName: string | null;
	notes: string;
}> {
	const todayStr = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
	const endOfWeekStr = addDaysToStr(todayStr, 7);

	let query = `
		SELECT 
			t.id, t.title, t.notes, t.due_date, t.recurrence_type, t.recurrence_interval, t.recurrence_unit,
			c.name AS category_name,
			u.name AS assigned_user_name
		FROM tasks t
		LEFT JOIN task_categories c ON c.id = t.category_id
		LEFT JOIN users u ON u.id = t.assigned_to
		WHERE t.household_id = ? AND t.deleted = 0 AND t.is_completed = 0
	`;
	const params: any[] = [householdId];

	if (options?.category) {
		query += ' AND (LOWER(c.name) = LOWER(?) OR c.id = ?)';
		params.push(options.category.trim(), options.category.trim());
	}

	query += `
		ORDER BY 
			CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END,
			t.due_date ASC,
			t.created_at ASC
	`;

	const rows = db.prepare(query).all(...params) as any[];

	const tasks = rows.map((r) => {
		let dueStatus = 'none';
		if (r.due_date) {
			if (r.due_date < todayStr) dueStatus = 'overdue';
			else if (r.due_date === todayStr) dueStatus = 'today';
			else if (r.due_date <= endOfWeekStr) dueStatus = 'this_week';
			else dueStatus = 'later';
		}
		return {
			id: r.id,
			title: r.title,
			categoryName: r.category_name || 'Allgemein',
			dueDate: r.due_date,
			dueStatus,
			assignedUserName: r.assigned_user_name,
			notes: r.notes || ''
		};
	});

	if (options?.dueStatus) {
		const targetStatus = options.dueStatus.toLowerCase();
		return tasks.filter((t) => t.dueStatus === targetStatus);
	}

	return tasks;
}

function getGermanWeekdayShort(dateStr: string): string {
	try {
		const [y, m, d] = dateStr.split('-').map(Number);
		const dObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
		return new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short' }).format(dObj);
	} catch {
		return '';
	}
}

function addDaysToStr(dateStr: string, days: number): string {
	const [y, m, d] = dateStr.split('-').map(Number);
	const date = new Date(Date.UTC(y, m - 1, d + days));
	return date.toISOString().slice(0, 10);
}

// ----------------- DB Executor -----------------

export function executeAssistantPlan(
	householdId: string,
	userId: string,
	aiResult: AssistantAiResult,
	context?: AssistantContext
): AssistantApiResponse {
	const undoId = randomUUID();
	const now = Date.now();
	const undoSnapshot: UndoSnapshotData = {};
	let hasDbModifications = false;
	const summaryParts: string[] = [];

	const executedActions: NonNullable<AssistantApiResponse['actions']> = [];
	const cards: AssistantCard[] = [];

	// Map bestehender Rezepte für automatische Verknüpfung
	const recipes = context?.recipes ?? listRecipes(householdId);
	const recipeByTitle = new Map<string, string>();
	for (const r of recipes) {
		recipeByTitle.set(normalizeName(r.title), r.id);
	}

	let mealplanUpdatedCount = 0;
	let shoppingAddedCount = 0;
	let shoppingToggledCount = 0;
	let tasksCreatedCount = 0;
	let tasksCompletedCount = 0;
	let tasksDeletedCount = 0;

	db.exec('BEGIN');
	try {
		// 1. Essensplan-Aktionen
		const reschedule = aiResult.mealplanReschedule;
		if (
			reschedule &&
			((reschedule.entries && reschedule.entries.length > 0) ||
				reschedule.shift ||
				(reschedule.deleteDates && reschedule.deleteDates.length > 0))
		) {
			const affectedDates: string[] = [];
			if (reschedule.shift) affectedDates.push(reschedule.shift.fromDateStr);
			if (reschedule.entries) affectedDates.push(...reschedule.entries.map((e) => e.dateStr));
			if (reschedule.deleteDates) affectedDates.push(...reschedule.deleteDates);

			affectedDates.sort();
			const minDate = affectedDates[0] || context?.todayStr || '2000-01-01';
			const maxDate = addDaysToStr(affectedDates[affectedDates.length - 1] || minDate, 14);

			// Vorherigen Zustand erfassen für Undo
			const existingRows = db
				.prepare(
					`SELECT * FROM meal_plan_entries
					 WHERE household_id = ? AND date_str >= ? AND date_str <= ?
					 ORDER BY date_str ASC, created_at ASC`
				)
				.all(householdId, minDate, maxDate) as unknown as MealPlanDbRow[];

			undoSnapshot.mealPlan = {
				minDate,
				maxDate,
				originalEntries: existingRows
			};

			const originalMap = new Map<string, MealPlanDbRow>();
			for (const r of existingRows) {
				originalMap.set(r.date_str, r);
			}

			// A) Pauschaler Shift falls angegeben
			if (reschedule.shift && reschedule.shift.deltaDays !== 0) {
				const fromDate = reschedule.shift.fromDateStr;
				const delta = reschedule.shift.deltaDays;
				const rowsToShift = db
					.prepare(
						`SELECT id, date_str FROM meal_plan_entries
						 WHERE household_id = ? AND date_str >= ?
						 ORDER BY date_str DESC, created_at DESC`
					)
					.all(householdId, fromDate) as unknown as { id: string; date_str: string }[];

				const updateShiftStmt = db.prepare(
					'UPDATE meal_plan_entries SET date_str = ?, updated_at = ? WHERE id = ?'
				);
				for (const r of rowsToShift) {
					updateShiftStmt.run(addDaysToStr(r.date_str, delta), now, r.id);
				}

				if (reschedule.shift.insertEntryTitle) {
					db.prepare(
						`INSERT INTO meal_plan_entries (
							id, household_id, date_str, meal_type, title, recipe_id,
							is_leftover, is_skipped, note, cooked, created_by, created_at, updated_at
						) VALUES (?, ?, ?, 'dinner', ?, NULL, 0, 0, '', 0, ?, ?, ?)`
					).run(randomUUID(), householdId, fromDate, reschedule.shift.insertEntryTitle, userId, now, now);
				}
			}

			// B) Explizite Tages-Einträge setzen / überschreiben
			const dayChanges: DayChange[] = [];

			if (reschedule.entries && reschedule.entries.length > 0) {
				const upsertStmt = db.prepare(
					`INSERT INTO meal_plan_entries (
						id, household_id, date_str, meal_type, title, recipe_id,
						is_leftover, is_skipped, note, cooked, created_by, created_at, updated_at
					) VALUES (?, ?, ?, 'dinner', ?, ?, ?, ?, ?, 0, ?, ?, ?)
					ON CONFLICT(id) DO UPDATE SET
						title = excluded.title,
						recipe_id = excluded.recipe_id,
						is_leftover = excluded.is_leftover,
						is_skipped = excluded.is_skipped,
						note = excluded.note,
						updated_at = excluded.updated_at
					WHERE meal_plan_entries.household_id = excluded.household_id`
				);

				for (const e of reschedule.entries) {
					const dateStr = e.dateStr;
					const title = (e.title || '').trim().slice(0, 150);
					if (!title) continue;

					// Rezept-ID matchen falls nicht gegeben
					const recipeId = e.recipeId || recipeByTitle.get(normalizeName(title)) || null;
					const isSkipped = e.isSkipped ? 1 : 0;
					const isLeftover = e.isLeftover ? 1 : 0;
					const note = (e.note ?? '').trim().slice(0, 500);

					const prev = originalMap.get(dateStr);
					const existingOnDate = db
						.prepare('SELECT id FROM meal_plan_entries WHERE household_id = ? AND date_str = ?')
						.get(householdId, dateStr) as { id: string } | undefined;

					const entryId = existingOnDate ? existingOnDate.id : randomUUID();

					upsertStmt.run(
						entryId,
						householdId,
						dateStr,
						title,
						recipeId,
						isLeftover,
						isSkipped,
						note,
						userId,
						now,
						now
					);
					mealplanUpdatedCount++;

					dayChanges.push({
						date: dateStr,
						dayName: getGermanWeekdayShort(dateStr),
						fromDish: prev ? prev.title : undefined,
						toDish: title,
						note: note || undefined,
						isSkipped: !!isSkipped
					});
				}
			}

			// C) Gelöschte Tage
			if (reschedule.deleteDates && reschedule.deleteDates.length > 0) {
				const delStmt = db.prepare(
					'DELETE FROM meal_plan_entries WHERE household_id = ? AND date_str = ?'
				);
				for (const d of reschedule.deleteDates) {
					delStmt.run(householdId, d);
				}
			}

			if (mealplanUpdatedCount > 0 || reschedule.shift) {
				hasDbModifications = true;
				executedActions.push({
					type: 'mealplan_reschedule',
					description: reschedule.summary || `Essensplan aktualisiert (${mealplanUpdatedCount} Tage)`,
					details: { updatedCount: mealplanUpdatedCount, dayChanges }
				});
				summaryParts.push('Essensplan verschoben/angepasst');

				const rescheduleCard: AssistantRescheduleCard = {
					type: 'reschedule',
					id: randomUUID(),
					summary: reschedule.summary || 'Essensplan aktualisiert',
					changes: dayChanges,
					undoId,
					undone: false
				};
				cards.push(rescheduleCard);
			}
		}

		// 2. Einkaufsliste: Artikel hinzufügen
		if (aiResult.shoppingAdd && aiResult.shoppingAdd.length > 0) {
			const addedItems: Array<{ id: string; name: string; qty: string; category: string }> = [];
			const insertedIds: string[] = [];

			const insertItemStmt = db.prepare(
				`INSERT INTO list_items (
					id, household_id, name, qty, category, checked, created_by, created_at, updated_at
				) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`
			);

			const upsertProdStmt = db.prepare(
				`INSERT INTO products (household_id, name_norm, name, category, times_added)
				 VALUES (?, ?, ?, ?, 1)
				 ON CONFLICT (household_id, name_norm) DO UPDATE SET
				   times_added = products.times_added + 1`
			);

			for (const item of aiResult.shoppingAdd) {
				const name = (item.name || '').trim().slice(0, 80);
				if (!name) continue;
				const qty = (item.qty ?? '').trim().slice(0, 30);
				const category = isCategory(item.category)
					? item.category
					: lookupCategory(householdId, name);

				const itemId = randomUUID();
				insertItemStmt.run(itemId, householdId, name, qty, category, userId, now, now);
				upsertProdStmt.run(householdId, normalizeName(name), name, category);

				insertedIds.push(itemId);
				addedItems.push({ id: itemId, name, qty, category });
			}

			if (addedItems.length > 0) {
				hasDbModifications = true;
				shoppingAddedCount = addedItems.length;
				undoSnapshot.shoppingList = undoSnapshot.shoppingList || { insertedIds: [], previousItems: [] };
				undoSnapshot.shoppingList.insertedIds.push(...insertedIds);

				executedActions.push({
					type: 'shopping_add',
					description: `${addedItems.length} Artikel zur Einkaufsliste hinzugefügt`,
					details: addedItems
				});
				summaryParts.push(`${addedItems.length} Artikel zur Einkaufsliste hinzugefügt`);
			}
		}

		// 3. Einkaufsliste: Artikel abhaken / wiederherstellen
		if (aiResult.shoppingToggle && aiResult.shoppingToggle.length > 0) {
			const toggled: Array<{ id: string; name: string; checked: boolean }> = [];
			const previousItems: Array<{ id: string; checked: number; checked_at: number | null; updated_at: number }> = [];

			const findById = db.prepare(
				'SELECT id, name, category, checked, checked_at, updated_at FROM list_items WHERE household_id = ? AND id = ? AND deleted = 0'
			);
			const updateCheck = db.prepare(
				'UPDATE list_items SET checked = ?, checked_at = ?, updated_at = ? WHERE id = ? AND household_id = ?'
			);

			for (const toggle of aiResult.shoppingToggle) {
				let row: { id: string; name: string; category: string; checked: number; checked_at: number | null; updated_at: number } | undefined;
				if (toggle.id) {
					row = findById.get(householdId, toggle.id) as any;
				}
				if (!row && toggle.name) {
					const norm = normalizeName(toggle.name);
					const allOpen = db
						.prepare('SELECT id, name, category, checked, checked_at, updated_at FROM list_items WHERE household_id = ? AND deleted = 0')
						.all(householdId) as any[];
					row = allOpen.find((i) => normalizeName(i.name) === norm || normalizeName(i.name).includes(norm));
				}

				if (row) {
					previousItems.push({
						id: row.id,
						checked: row.checked,
						checked_at: row.checked_at,
						updated_at: row.updated_at
					});
					const nextChecked = toggle.checked ? 1 : 0;
					updateCheck.run(nextChecked, nextChecked ? now : null, now, row.id, householdId);
					toggled.push({ id: row.id, name: row.name, checked: !!nextChecked });
				}
			}

			if (toggled.length > 0) {
				hasDbModifications = true;
				shoppingToggledCount = toggled.length;
				undoSnapshot.shoppingList = undoSnapshot.shoppingList || { insertedIds: [], previousItems: [] };
				undoSnapshot.shoppingList.previousItems.push(...previousItems);

				executedActions.push({
					type: 'shopping_toggle',
					description: `${toggled.length} Artikel abgehakt`,
					details: toggled
				});
				summaryParts.push(`${toggled.length} Artikel abgehakt`);
			}
		}

		// 4. Aufgaben-Aktionen (create_task, complete_task, delete_task, list_tasks)
		const tasksToCreate = (aiResult.taskCreate || aiResult.create_task || []) as AssistantTaskCreateInput[];
		const tasksToComplete = (aiResult.taskComplete || aiResult.complete_task || []) as AssistantTaskCompleteInput[];
		const tasksToDelete = (aiResult.taskDelete || aiResult.delete_task || []) as AssistantTaskDeleteInput[];

		// A) Aufgaben erstellen
		if (tasksToCreate.length > 0) {
			const createdItems: Array<{ id: string; title: string; categoryId: string; dueDate: string | null }> = [];
			const insertedIds: string[] = [];

			const insertTaskStmt = db.prepare(`
				INSERT INTO tasks (
					id, household_id, category_id, title, notes, assigned_to, due_date,
					recurrence_type, recurrence_interval, recurrence_unit, seasonal_month, seasonal_day,
					is_completed, completed_at, completed_by, deleted, created_by, created_at, updated_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, 0, ?, ?, ?)
			`);

			for (const t of tasksToCreate) {
				const title = (t.title || '').trim().slice(0, 200);
				if (!title) continue;

				const categoryId = getOrCreateCategory(householdId, t.categoryId || t.categoryName);
				const assignedTo = resolveUserId(householdId, t.assignedTo || t.assignedToName);
				const dueDate = t.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate.trim()) ? t.dueDate.trim() : null;
				const rec = t.recurrence || { type: 'once' };
				const recType = ['once', 'sliding', 'fixed', 'seasonal'].includes(rec.type) ? rec.type : 'once';
				const recInterval = rec.interval && rec.interval > 0 ? rec.interval : null;
				const recUnit = rec.unit && ['days', 'weeks', 'months', 'years'].includes(rec.unit) ? rec.unit : null;
				const seasonalMonth = rec.month && rec.month >= 1 && rec.month <= 12 ? rec.month : null;
				const seasonalDay = rec.day && rec.day >= 1 && rec.day <= 31 ? rec.day : null;
				const notes = (t.notes || '').trim().slice(0, 2000);

				const taskId = randomUUID();
				insertTaskStmt.run(
					taskId,
					householdId,
					categoryId,
					title,
					notes,
					assignedTo,
					dueDate,
					recType,
					recInterval,
					recUnit,
					seasonalMonth,
					seasonalDay,
					userId,
					now,
					now
				);

				insertedIds.push(taskId);
				createdItems.push({ id: taskId, title, categoryId, dueDate });
			}

			if (createdItems.length > 0) {
				hasDbModifications = true;
				tasksCreatedCount = createdItems.length;
				undoSnapshot.tasks = undoSnapshot.tasks || {};
				undoSnapshot.tasks.insertedIds = undoSnapshot.tasks.insertedIds || [];
				undoSnapshot.tasks.insertedIds.push(...insertedIds);

				executedActions.push({
					type: 'create_task',
					description: `${createdItems.length} Aufgabe${createdItems.length === 1 ? '' : 'n'} erstellt`,
					details: createdItems
				});
				summaryParts.push(`${createdItems.length} Aufgabe${createdItems.length === 1 ? '' : 'n'} erstellt`);
			}
		}

		// B) Aufgaben als erledigt markieren
		if (tasksToComplete.length > 0) {
			const completedItems: Array<{ id: string; title: string }> = [];
			const completedUndoList: NonNullable<NonNullable<UndoSnapshotData['tasks']>['completedTasks']> = [];

			const findById = db.prepare(
				'SELECT * FROM tasks WHERE household_id = ? AND id = ? AND deleted = 0 AND is_completed = 0'
			);
			const findByTitle = db.prepare(
				'SELECT * FROM tasks WHERE household_id = ? AND LOWER(title) LIKE LOWER(?) AND deleted = 0 AND is_completed = 0 LIMIT 1'
			);
			const insertCompStmt = db.prepare(`
				INSERT INTO task_completions (id, task_id, household_id, completed_by, completed_at, due_date_at_completion, notes)
				VALUES (?, ?, ?, ?, ?, ?, '')
			`);
			const markOnceStmt = db.prepare(
				'UPDATE tasks SET is_completed = 1, completed_at = ?, completed_by = ?, updated_at = ? WHERE id = ? AND household_id = ?'
			);
			const advanceRecStmt = db.prepare(
				'UPDATE tasks SET due_date = ?, updated_at = ? WHERE id = ? AND household_id = ?'
			);

			for (const t of tasksToComplete) {
				let row: any = undefined;
				if (t.id) {
					row = findById.get(householdId, t.id);
				}
				if (!row && t.title) {
					row = findByTitle.get(householdId, `%${t.title.trim()}%`);
				}

				if (row) {
					const compId = randomUUID();
					insertCompStmt.run(compId, row.id, householdId, userId, now, row.due_date);

					completedUndoList.push({
						taskId: row.id,
						completionId: compId,
						previousDueDate: row.due_date,
						previousCompleted: row.is_completed,
						previousCompletedAt: row.completed_at,
						previousCompletedBy: row.completed_by
					});

					if (row.recurrence_type === 'once') {
						markOnceStmt.run(now, userId, now, row.id, householdId);
					} else {
						const nextDue = calculateNextDueDate(
							row.recurrence_type,
							row.recurrence_interval,
							row.recurrence_unit,
							row.seasonal_month,
							row.seasonal_day,
							row.due_date
						);
						advanceRecStmt.run(nextDue, now, row.id, householdId);
					}

					completedItems.push({ id: row.id, title: row.title });
				}
			}

			if (completedItems.length > 0) {
				hasDbModifications = true;
				tasksCompletedCount = completedItems.length;
				undoSnapshot.tasks = undoSnapshot.tasks || {};
				undoSnapshot.tasks.completedTasks = undoSnapshot.tasks.completedTasks || [];
				undoSnapshot.tasks.completedTasks.push(...completedUndoList);

				executedActions.push({
					type: 'complete_task',
					description: `${completedItems.length} Aufgabe${completedItems.length === 1 ? '' : 'n'} erledigt`,
					details: completedItems
				});
				summaryParts.push(`${completedItems.length} Aufgabe${completedItems.length === 1 ? '' : 'n'} erledigt`);
			}
		}

		// C) Aufgaben löschen
		if (tasksToDelete.length > 0) {
			const deletedItems: Array<{ id: string; title: string }> = [];
			const deletedUndoList: NonNullable<NonNullable<UndoSnapshotData['tasks']>['deletedTasks']> = [];

			const findById = db.prepare(
				'SELECT * FROM tasks WHERE household_id = ? AND id = ? AND deleted = 0'
			);
			const findByTitle = db.prepare(
				'SELECT * FROM tasks WHERE household_id = ? AND LOWER(title) LIKE LOWER(?) AND deleted = 0 LIMIT 1'
			);
			const softDeleteStmt = db.prepare(
				'UPDATE tasks SET deleted = 1, updated_at = ? WHERE id = ? AND household_id = ?'
			);

			for (const t of tasksToDelete) {
				let row: any = undefined;
				if (t.id) {
					row = findById.get(householdId, t.id);
				}
				if (!row && t.title) {
					row = findByTitle.get(householdId, `%${t.title.trim()}%`);
				}

				if (row) {
					deletedUndoList.push({
						taskId: row.id,
						previousDeleted: row.deleted
					});
					softDeleteStmt.run(now, row.id, householdId);
					deletedItems.push({ id: row.id, title: row.title });
				}
			}

			if (deletedItems.length > 0) {
				hasDbModifications = true;
				tasksDeletedCount = deletedItems.length;
				undoSnapshot.tasks = undoSnapshot.tasks || {};
				undoSnapshot.tasks.deletedTasks = undoSnapshot.tasks.deletedTasks || [];
				undoSnapshot.tasks.deletedTasks.push(...deletedUndoList);

				executedActions.push({
					type: 'delete_task',
					description: `${deletedItems.length} Aufgabe${deletedItems.length === 1 ? '' : 'n'} gelöscht`,
					details: deletedItems
				});
				summaryParts.push(`${deletedItems.length} Aufgabe${deletedItems.length === 1 ? '' : 'n'} gelöscht`);
			}
		}

		// D) Aufgaben auflisten (list_tasks) falls explizit aufgerufen
		const listOptions = aiResult.taskList || aiResult.list_tasks;
		if (listOptions) {
			const listed = executeTaskList(householdId, listOptions);
			executedActions.push({
				type: 'list_tasks',
				description: `${listed.length} Aufgabe${listed.length === 1 ? '' : 'n'} gefunden`,
				details: listed
			});
		}

		// 5. Undo-Snapshot in DB persistieren falls Modifikationen stattfanden
		if (hasDbModifications) {
			const summary = summaryParts.join(', ') || 'Assistent-Aktion ausgeführt';
			db.prepare(
				`INSERT INTO assistant_undo_snapshots (id, household_id, user_id, summary, snapshot_json, created_at)
				 VALUES (?, ?, ?, ?, ?, ?)`
			).run(undoId, householdId, userId, summary, JSON.stringify(undoSnapshot), now);
		}

		db.exec('COMMIT');
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}

	// 6. SSE-Events publishen
	if (mealplanUpdatedCount > 0 || aiResult.mealplanReschedule?.shift) {
		publish(householdId, 'changed');
		publish(householdId, 'mealplan');
	}
	if (shoppingAddedCount > 0 || shoppingToggledCount > 0) {
		publish(householdId, 'changed');
		publish(householdId, 'list');
	}
	if (tasksCreatedCount > 0 || tasksCompletedCount > 0 || tasksDeletedCount > 0) {
		publish(householdId, 'changed');
		publish(householdId, 'tasks');
	}

	// 7. Karten zusammenstellen
	// A) Zutaten-Checkliste
	if (aiResult.ingredientsChecklist && aiResult.ingredientsChecklist.items?.length) {
		const openNorms = new Set(
			(context?.shoppingItems ?? [])
				.filter((s) => !s.checked)
				.map((s) => normalizeName(s.name))
		);

		const items: IngredientItem[] = aiResult.ingredientsChecklist.items
			.filter((i) => i.name && i.name.trim() && !openNorms.has(normalizeName(i.name)))
			.map((i) => {
				const name = i.name.trim();
				const cat = isCategory(i.category) ? i.category : guessCategory(name) || DEFAULT_CATEGORY;
				return {
					id: randomUUID(),
					name,
					amount: (i.qty ?? '').trim(),
					category: cat,
					selected: i.checked !== false // Default true
				};
			});

		if (items.length > 0) {
			const ingCard: AssistantIngredientsCard = {
				type: 'ingredients',
				id: randomUUID(),
				title: aiResult.ingredientsChecklist.recipeTitle || 'Zutaten',
				items,
				submitted: false
			};
			cards.push(ingCard);
		}
	}

	// B) Rezept-Entwurf
	if (aiResult.recipeDraft && aiResult.recipeDraft.title) {
		const draft: RecipeDraft = {
			title: aiResult.recipeDraft.title.trim(),
			description: (aiResult.recipeDraft.description ?? '').trim(),
			servings: Math.max(1, aiResult.recipeDraft.servings || 4),
			prepTimeMinutes: aiResult.recipeDraft.prepTimeMinutes || null,
			ingredients: (aiResult.recipeDraft.ingredients ?? []).map((i) => ({
				name: i.name.trim(),
				amount: (i.qty ?? '').trim(),
				category: isCategory(i.category) ? i.category : guessCategory(i.name) || DEFAULT_CATEGORY
			})),
			instructions: (aiResult.recipeDraft.instructions ?? []).map((s) => s.trim()).filter(Boolean),
			tags: (aiResult.recipeDraft.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)
		};

		const recCard: AssistantRecipeCard = {
			type: 'recipe',
			id: randomUUID(),
			recipe: draft,
			undoId: hasDbModifications ? undoId : undefined
		};
		cards.push(recCard);
	}

	return {
		reply: aiResult.reply,
		transcript: aiResult.transcript?.trim() || null,
		undoId: hasDbModifications ? undoId : null,
		actions: executedActions.length > 0 ? executedActions : undefined,
		cards: cards.length > 0 ? cards : undefined
	};
}

// ----------------- Rollback / Undo -----------------

export function undoLastAction(
	householdId: string,
	undoId?: string
): { ok: boolean; summary: string } {
	let row: { id: string; summary: string; snapshot_json: string } | undefined;
	if (undoId) {
		row = db
			.prepare(
				'SELECT id, summary, snapshot_json FROM assistant_undo_snapshots WHERE id = ? AND household_id = ?'
			)
			.get(undoId, householdId) as any;
	} else {
		row = db
			.prepare(
				'SELECT id, summary, snapshot_json FROM assistant_undo_snapshots WHERE household_id = ? ORDER BY created_at DESC LIMIT 1'
			)
			.get(householdId) as any;
	}

	if (!row) {
		return { ok: false, summary: 'Keine Aktion zum Rückgängigmachen gefunden.' };
	}

	const snapshot: UndoSnapshotData = JSON.parse(row.snapshot_json);
	let mealPlanRestored = false;
	let shoppingRestored = false;
	let recipeRestored = false;
	let tasksRestored = false;

	db.exec('BEGIN');
	try {
		// 1. Essensplan wiederherstellen
		if (snapshot.mealPlan) {
			const { minDate, maxDate, originalEntries } = snapshot.mealPlan;
			db.prepare(
				'DELETE FROM meal_plan_entries WHERE household_id = ? AND date_str >= ? AND date_str <= ?'
			).run(householdId, minDate, maxDate);

			const insertStmt = db.prepare(
				`INSERT INTO meal_plan_entries (
					id, household_id, date_str, meal_type, title, recipe_id,
					is_leftover, is_skipped, note, cooked, created_by, created_at, updated_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			);
			for (const e of originalEntries) {
				insertStmt.run(
					e.id,
					e.household_id,
					e.date_str,
					e.meal_type,
					e.title,
					e.recipe_id,
					e.is_leftover,
					e.is_skipped,
					e.note,
					e.cooked,
					e.created_by,
					e.created_at,
					e.updated_at
				);
			}
			mealPlanRestored = true;
		}

		// 2. Einkaufsliste wiederherstellen
		if (snapshot.shoppingList) {
			if (snapshot.shoppingList.insertedIds?.length) {
				const delStmt = db.prepare('DELETE FROM list_items WHERE household_id = ? AND id = ?');
				for (const id of snapshot.shoppingList.insertedIds) {
					delStmt.run(householdId, id);
				}
				shoppingRestored = true;
			}
			if (snapshot.shoppingList.previousItems?.length) {
				const updateStmt = db.prepare(
					'UPDATE list_items SET checked = ?, checked_at = ?, updated_at = ? WHERE id = ? AND household_id = ?'
				);
				for (const item of snapshot.shoppingList.previousItems) {
					updateStmt.run(item.checked, item.checked_at, item.updated_at, item.id, householdId);
				}
				shoppingRestored = true;
			}
		}

		// 3. Rezepte wiederherstellen
		if (snapshot.recipes?.insertedIds?.length) {
			const delStmt = db.prepare('DELETE FROM recipes WHERE household_id = ? AND id = ?');
			for (const id of snapshot.recipes.insertedIds) {
				delStmt.run(householdId, id);
			}
			recipeRestored = true;
		}

		// 4. Aufgaben wiederherstellen
		if (snapshot.tasks) {
			if (snapshot.tasks.insertedIds?.length) {
				const delStmt = db.prepare('DELETE FROM tasks WHERE household_id = ? AND id = ?');
				for (const id of snapshot.tasks.insertedIds) {
					delStmt.run(householdId, id);
				}
				tasksRestored = true;
			}
			if (snapshot.tasks.completedTasks?.length) {
				const delCompStmt = db.prepare('DELETE FROM task_completions WHERE id = ?');
				const restoreTaskStmt = db.prepare(
					'UPDATE tasks SET is_completed = ?, completed_at = ?, completed_by = ?, due_date = ?, updated_at = ? WHERE id = ? AND household_id = ?'
				);
				for (const item of snapshot.tasks.completedTasks) {
					if (item.completionId) {
						delCompStmt.run(item.completionId);
					}
					restoreTaskStmt.run(
						item.previousCompleted,
						item.previousCompletedAt,
						item.previousCompletedBy,
						item.previousDueDate,
						Date.now(),
						item.taskId,
						householdId
					);
				}
				tasksRestored = true;
			}
			if (snapshot.tasks.deletedTasks?.length) {
				const restoreDeletedStmt = db.prepare(
					'UPDATE tasks SET deleted = ?, updated_at = ? WHERE id = ? AND household_id = ?'
				);
				for (const item of snapshot.tasks.deletedTasks) {
					restoreDeletedStmt.run(item.previousDeleted, Date.now(), item.taskId, householdId);
				}
				tasksRestored = true;
			}
		}

		// Undo-Snapshot löschen
		db.prepare('DELETE FROM assistant_undo_snapshots WHERE id = ?').run(row.id);
		db.exec('COMMIT');
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}

	// SSE-Events senden
	if (mealPlanRestored) {
		publish(householdId, 'changed');
		publish(householdId, 'mealplan');
	}
	if (shoppingRestored) {
		publish(householdId, 'changed');
		publish(householdId, 'list');
	}
	if (recipeRestored) {
		publish(householdId, 'changed');
	}
	if (tasksRestored) {
		publish(householdId, 'changed');
		publish(householdId, 'tasks');
	}

	return { ok: true, summary: `Rückgängig gemacht: ${row.summary}` };
}

// ----------------- Direkte Aktionsausführung (ohne KI-Roundtrip) -----------------

export function executeShoppingAddDirect(
	householdId: string,
	userId: string,
	items: AssistantShoppingAdd[]
): AssistantApiResponse {
	const fakeAiResult: AssistantAiResult = {
		reply: `${items.length} Zutat${items.length === 1 ? '' : 'en'} zur Einkaufsliste hinzugefügt.`,
		shoppingAdd: items
	};
	return executeAssistantPlan(householdId, userId, fakeAiResult);
}

export function executeRecipeSaveDirect(
	householdId: string,
	userId: string,
	recipeDraft: RecipeDraft
): { ok: boolean; recipe: any; undoId: string } {
	const undoId = randomUUID();
	const saved = saveRecipe(householdId, userId, {
		title: recipeDraft.title,
		description: recipeDraft.description,
		servings: recipeDraft.servings,
		prepTimeMinutes: recipeDraft.prepTimeMinutes,
		ingredients: recipeDraft.ingredients.map((i) => ({
			name: i.name,
			qty: i.amount || '',
			category: i.category
		})),
		instructions: recipeDraft.instructions,
		tags: recipeDraft.tags,
		notes: recipeDraft.notes
	});

	// Snapshot für Undo anlegen
	const undoSnapshot: UndoSnapshotData = {
		recipes: {
			insertedIds: [saved.id]
		}
	};
	db.prepare(
		`INSERT INTO assistant_undo_snapshots (id, household_id, user_id, summary, snapshot_json, created_at)
		 VALUES (?, ?, ?, ?, ?, ?)`
	).run(undoId, householdId, userId, `Rezept "${saved.title}" gespeichert`, JSON.stringify(undoSnapshot), Date.now());

	return { ok: true, recipe: saved, undoId };
}

export function executeTaskCreateDirect(
	householdId: string,
	userId: string,
	tasks: AssistantTaskCreateInput[]
): AssistantApiResponse {
	const fakeAiResult: AssistantAiResult = {
		reply: `${tasks.length} Aufgabe${tasks.length === 1 ? '' : 'n'} erstellt.`,
		taskCreate: tasks
	};
	return executeAssistantPlan(householdId, userId, fakeAiResult);
}

export function executeTaskCompleteDirect(
	householdId: string,
	userId: string,
	tasks: AssistantTaskCompleteInput[]
): AssistantApiResponse {
	const fakeAiResult: AssistantAiResult = {
		reply: `${tasks.length} Aufgabe${tasks.length === 1 ? '' : 'n'} als erledigt markiert.`,
		taskComplete: tasks
	};
	return executeAssistantPlan(householdId, userId, fakeAiResult);
}

export function executeTaskDeleteDirect(
	householdId: string,
	userId: string,
	tasks: AssistantTaskDeleteInput[]
): AssistantApiResponse {
	const fakeAiResult: AssistantAiResult = {
		reply: `${tasks.length} Aufgabe${tasks.length === 1 ? '' : 'n'} gelöscht.`,
		taskDelete: tasks
	};
	return executeAssistantPlan(householdId, userId, fakeAiResult);
}

export function executeTaskListDirect(
	householdId: string,
	options?: { category?: string; dueStatus?: string }
): Array<{
	id: string;
	title: string;
	categoryName: string;
	dueDate: string | null;
	dueStatus: string;
	assignedUserName: string | null;
	notes: string;
}> {
	return executeTaskList(householdId, options);
}

// ----------------- Haupt-Pipeline mit Gemini -----------------

export interface AssistantHistoryTurn {
	role: 'user' | 'assistant';
	text: string;
}

export async function processAssistantInput(
	householdId: string,
	userId: string,
	input: {
		text?: string;
		audio?: Buffer;
		mimeType?: string;
		history?: AssistantHistoryTurn[];
	}
): Promise<AssistantApiResponse> {
	const client = getAiClient();
	if (!client) {
		throw new Error('KI ist nicht konfiguriert');
	}

	const context = getAssistantContext(householdId, userId);
	const systemPrompt = buildAssistantSystemPrompt(context);

	const parts: any[] = [];

	if (input.history && Array.isArray(input.history) && input.history.length > 0) {
		const validHistory = input.history
			.filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.text === 'string' && h.text.trim())
			.slice(-6);
		if (validHistory.length > 0) {
			const historyLines = validHistory
				.map((h) => `${h.role === 'user' ? 'Nutzer' : 'Assistent'}: ${h.text.trim().slice(0, 600)}`)
				.join('\n');
			parts.push({
				text: `Bisheriger Gesprächsverlauf (zur Einordnung von Rückfragen/Bezugnahmen):\n${historyLines}`
			});
		}
	}

	if (input.audio && input.mimeType) {
		parts.push({
			inlineData: {
				mimeType: input.mimeType,
				data: input.audio.toString('base64')
			}
		});
		if (!input.text?.trim()) {
			parts.push({
				text: 'Bitte transkribiere diese Spracheingabe in das Feld `transcript` und führe die gewünschten Aktionen aus.'
			});
		}
	}

	if (input.text && input.text.trim()) {
		parts.push({
			text: `Aktuelle Benutzereingabe: ${input.text.trim()}`
		});
	}

	const res = await client.models.generateContent({
		model: aiModel(),
		contents: [
			{
				role: 'user',
				parts
			}
		],
		config: {
			systemInstruction: systemPrompt,
			responseMimeType: 'application/json',
			responseJsonSchema: ASSISTANT_RESPONSE_SCHEMA,
			temperature: 0.1
		}
	});

	const aiResult: AssistantAiResult = JSON.parse(res.text ?? '{}');
	return executeAssistantPlan(householdId, userId, aiResult, context);
}
