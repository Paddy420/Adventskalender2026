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

export interface AssistantAiResult {
	reply: string;
	mealplanReschedule?: AssistantMealPlanAction;
	shoppingAdd?: AssistantShoppingAdd[];
	shoppingToggle?: AssistantShoppingToggle[];
	recipeDraft?: AssistantRecipeDraftInput;
	ingredientsChecklist?: AssistantIngredientsChecklistInput;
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
}

// ----------------- JSON Schema für Gemini 3.8 Flash -----------------

export const ASSISTANT_RESPONSE_SCHEMA = {
	type: 'object',
	properties: {
		reply: {
			type: 'string',
			description: 'Freundliche, prägnante Bestätigung oder Antwort auf Deutsch für den Nutzer. Wird ggf. per Sprache vorgelesen.'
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
		}
	},
	required: ['reply']
};

// ----------------- Hilfsfunktionen -----------------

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

		// 4. Undo-Snapshot in DB persistieren falls Modifikationen stattfanden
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

	// 5. SSE-Events publishen
	if (mealplanUpdatedCount > 0 || aiResult.mealplanReschedule?.shift) {
		publish(householdId, 'changed');
		publish(householdId, 'mealplan');
	}
	if (shoppingAddedCount > 0 || shoppingToggledCount > 0) {
		publish(householdId, 'changed');
		publish(householdId, 'list');
	}

	// 6. Karten zusammenstellen
	// A) Zutaten-Checkliste
	if (aiResult.ingredientsChecklist && aiResult.ingredientsChecklist.items?.length) {
		const items: IngredientItem[] = aiResult.ingredientsChecklist.items
			.filter((i) => i.name && i.name.trim())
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

// ----------------- Haupt-Pipeline mit Gemini -----------------

export async function processAssistantInput(
	householdId: string,
	userId: string,
	input: {
		text?: string;
		audio?: Buffer;
		mimeType?: string;
	}
): Promise<AssistantApiResponse> {
	const client = getAiClient();
	if (!client) {
		throw new Error('KI ist nicht konfiguriert');
	}

	const context = getAssistantContext(householdId);
	const systemPrompt = buildAssistantSystemPrompt(context);

	const parts: any[] = [{ text: systemPrompt }];

	if (input.audio && input.mimeType) {
		parts.push({
			inlineData: {
				mimeType: input.mimeType,
				data: input.audio.toString('base64')
			}
		});
	}

	if (input.text && input.text.trim()) {
		parts.push({
			text: `Benutzereingabe: ${input.text.trim()}`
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
			responseMimeType: 'application/json',
			responseJsonSchema: ASSISTANT_RESPONSE_SCHEMA,
			temperature: 0.1
		}
	});

	const aiResult: AssistantAiResult = JSON.parse(res.text ?? '{}');
	return executeAssistantPlan(householdId, userId, aiResult, context);
}
