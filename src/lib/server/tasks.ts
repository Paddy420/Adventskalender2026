import { randomUUID } from 'node:crypto';
import { db } from './db.ts';
import { broadcastEvent } from './events.ts';
import type {
	Task,
	TaskCategory,
	TaskCompletion,
	TaskRecurrenceType,
	TaskRecurrenceUnit
} from '../types.ts';

// ----------------- Datum- & Intervall-Helfer -----------------

export function getTodayStr(): string {
	return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
}

export function addDaysToStr(dateStr: string, days: number): string {
	const [y, m, d] = dateStr.split('-').map(Number);
	const date = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
	return date.toISOString().slice(0, 10);
}

export function addIntervalToDate(
	dateStr: string,
	interval: number,
	unit: TaskRecurrenceUnit = 'days'
): string {
	const [y, m, d] = dateStr.split('-').map(Number);

	if (unit === 'days') {
		return addDaysToStr(dateStr, interval);
	}

	if (unit === 'weeks') {
		return addDaysToStr(dateStr, interval * 7);
	}

	if (unit === 'months') {
		const targetMonthTotal = m - 1 + interval;
		const targetYear = y + Math.floor(targetMonthTotal / 12);
		const targetMonth = ((targetMonthTotal % 12) + 12) % 12; // 0..11
		// Maximale Tage im Zielmonat ermitteln
		const maxDays = new Date(Date.UTC(targetYear, targetMonth + 1, 0, 12, 0, 0)).getUTCDate();
		const finalDay = Math.min(d, maxDays);
		const mm = String(targetMonth + 1).padStart(2, '0');
		const dd = String(finalDay).padStart(2, '0');
		return `${targetYear}-${mm}-${dd}`;
	}

	if (unit === 'years') {
		const targetYear = y + interval;
		// Schaltjahr beachten (z. B. 29. Feb auf Nicht-Schaltjahr)
		const maxDays = new Date(Date.UTC(targetYear, m, 0, 12, 0, 0)).getUTCDate();
		const finalDay = Math.min(d, maxDays);
		const mm = String(m).padStart(2, '0');
		const dd = String(finalDay).padStart(2, '0');
		return `${targetYear}-${mm}-${dd}`;
	}

	return addDaysToStr(dateStr, interval);
}

export function calculateNextSeasonalDate(
	month: number,
	day: number,
	refDateStr: string = getTodayStr()
): string {
	const refYear = parseInt(refDateStr.slice(0, 4), 10);
	const clampDay = (yr: number, mo: number, dy: number) => {
		const maxDays = new Date(Date.UTC(yr, mo, 0, 12, 0, 0)).getUTCDate();
		return Math.min(dy, maxDays);
	};

	const pad = (n: number) => String(n).padStart(2, '0');

	// Kandidat im aktuellen Jahr
	const dayThisYear = clampDay(refYear, month, day);
	const candidateThisYear = `${refYear}-${pad(month)}-${pad(dayThisYear)}`;

	if (refDateStr < candidateThisYear) {
		return candidateThisYear;
	}

	// Falls heute am oder nach dem Datum liegt -> Folgejahr
	const dayNextYear = clampDay(refYear + 1, month, day);
	return `${refYear + 1}-${pad(month)}-${pad(dayNextYear)}`;
}

export function calculateDueStatus(
	dueDate: string | null,
	refDateStr: string = getTodayStr()
): 'overdue' | 'today' | 'this_week' | 'later' | 'none' {
	if (!dueDate) return 'none';
	if (dueDate < refDateStr) return 'overdue';
	if (dueDate === refDateStr) return 'today';

	const [y1, m1, d1] = refDateStr.split('-').map(Number);
	const [y2, m2, d2] = dueDate.split('-').map(Number);
	const refDate = new Date(Date.UTC(y1, m1 - 1, d1, 12, 0, 0));
	const targetDate = new Date(Date.UTC(y2, m2 - 1, d2, 12, 0, 0));
	const diffDays = Math.round((targetDate.getTime() - refDate.getTime()) / (24 * 3600 * 1000));

	if (diffDays <= 7) {
		return 'this_week';
	}
	return 'later';
}

// ----------------- Categories CRUD -----------------

export const DEFAULT_TASK_CATEGORIES = [
	{ name: 'Haus & Haushalt', icon: 'home', sort_order: 1 },
	{ name: 'Garten', icon: 'flower', sort_order: 2 },
	{ name: 'Auto', icon: 'car', sort_order: 3 },
	{ name: 'Finanzen & Papierkram', icon: 'file-text', sort_order: 4 },
	{ name: 'Allgemein', icon: 'check-square', sort_order: 5 }
];

interface TaskCategoryRow {
	id: string;
	household_id: string;
	name: string;
	icon: string;
	sort_order: number;
	created_at: number;
}

function toTaskCategory(r: TaskCategoryRow): TaskCategory {
	return {
		id: r.id,
		householdId: r.household_id,
		name: r.name,
		icon: r.icon,
		sortOrder: r.sort_order,
		createdAt: r.created_at
	};
}

export function ensureDefaultCategories(householdId: string): void {
	const row = db
		.prepare('SELECT COUNT(*) as cnt FROM task_categories WHERE household_id = ?')
		.get(householdId) as { cnt: number };

	if (row && row.cnt === 0) {
		const stmt = db.prepare(
			'INSERT INTO task_categories (id, household_id, name, icon, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)'
		);
		const now = Date.now();
		for (const cat of DEFAULT_TASK_CATEGORIES) {
			stmt.run(randomUUID(), householdId, cat.name, cat.icon, cat.sort_order, now);
		}
	}
}

export function listCategories(householdId: string): TaskCategory[] {
	ensureDefaultCategories(householdId);
	const rows = db
		.prepare(
			'SELECT * FROM task_categories WHERE household_id = ? ORDER BY sort_order ASC, name ASC'
		)
		.all(householdId) as unknown as TaskCategoryRow[];
	return rows.map(toTaskCategory);
}

export function createCategory(householdId: string, name: string, icon: string): TaskCategory {
	const trimmedName = name.trim();
	if (!trimmedName) throw new Error('Name der Kategorie darf nicht leer sein');
	const trimmedIcon = icon.trim() || 'check-square';

	const maxOrderRow = db
		.prepare('SELECT MAX(sort_order) as max_order FROM task_categories WHERE household_id = ?')
		.get(householdId) as { max_order: number | null };
	const sortOrder = (maxOrderRow?.max_order ?? 0) + 1;

	const id = randomUUID();
	const now = Date.now();
	db.prepare(
		'INSERT INTO task_categories (id, household_id, name, icon, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	).run(id, householdId, trimmedName, trimmedIcon, sortOrder, now);

	broadcastEvent(householdId, { type: 'tasks:updated' });

	return {
		id,
		householdId,
		name: trimmedName,
		icon: trimmedIcon,
		sortOrder,
		createdAt: now
	};
}

export function updateCategory(
	id: string,
	householdId: string,
	data: { name?: string; icon?: string; sortOrder?: number }
): TaskCategory {
	const existing = db
		.prepare('SELECT * FROM task_categories WHERE id = ? AND household_id = ?')
		.get(id, householdId) as TaskCategoryRow | undefined;
	if (!existing) throw new Error('Kategorie nicht gefunden');

	const name = data.name !== undefined ? data.name.trim() : existing.name;
	const icon = data.icon !== undefined ? data.icon.trim() : existing.icon;
	const sortOrder = data.sortOrder !== undefined ? data.sortOrder : existing.sort_order;

	if (!name) throw new Error('Name der Kategorie darf nicht leer sein');

	db.prepare(
		'UPDATE task_categories SET name = ?, icon = ?, sort_order = ? WHERE id = ? AND household_id = ?'
	).run(name, icon, sortOrder, id, householdId);

	broadcastEvent(householdId, { type: 'tasks:updated' });

	return {
		id,
		householdId,
		name,
		icon,
		sortOrder,
		createdAt: existing.created_at
	};
}

export function deleteCategory(id: string, householdId: string, targetCategoryId?: string): void {
	const existing = db
		.prepare('SELECT * FROM task_categories WHERE id = ? AND household_id = ?')
		.get(id, householdId) as TaskCategoryRow | undefined;
	if (!existing) throw new Error('Kategorie nicht gefunden');

	if (targetCategoryId && targetCategoryId === id) {
		throw new Error('Zielkategorie darf nicht die zu löschende Kategorie sein');
	}

	const taskCountRow = db
		.prepare(
			'SELECT COUNT(*) as cnt FROM tasks WHERE category_id = ? AND household_id = ? AND deleted = 0'
		)
		.get(id, householdId) as { cnt: number };
	const activeCount = taskCountRow?.cnt ?? 0;

	if (activeCount > 0 && !targetCategoryId) {
		throw new Error(
			`Kategorie kann nicht gelöscht werden, da sie noch ${activeCount} Aufgabe(n) enthält. Bitte Zielkategorie angeben.`
		);
	}

	if (targetCategoryId) {
		const target = db
			.prepare('SELECT id FROM task_categories WHERE id = ? AND household_id = ?')
			.get(targetCategoryId, householdId);
		if (!target) throw new Error('Zielkategorie nicht gefunden');

		// Verschiebe alle Aufgaben (aktiv und soft-deleted)
		db.prepare(
			'UPDATE tasks SET category_id = ?, updated_at = ? WHERE category_id = ? AND household_id = ?'
		).run(targetCategoryId, Date.now(), id, householdId);
	} else {
		// Falls keine Aufgaben aktiv sind, aber evtl. gelöschte existieren (FK-Schutz)
		db.prepare('DELETE FROM tasks WHERE category_id = ? AND household_id = ? AND deleted = 1').run(
			id,
			householdId
		);
	}

	db.prepare('DELETE FROM task_categories WHERE id = ? AND household_id = ?').run(id, householdId);

	broadcastEvent(householdId, { type: 'tasks:updated' });
}

// ----------------- Tasks CRUD -----------------

interface TaskJoinedRow {
	id: string;
	household_id: string;
	category_id: string;
	title: string;
	notes: string;
	assigned_to: string | null;
	due_date: string | null;
	recurrence_type: TaskRecurrenceType;
	recurrence_interval: number | null;
	recurrence_unit: TaskRecurrenceUnit | null;
	seasonal_month: number | null;
	seasonal_day: number | null;
	is_completed: number;
	completed_at: number | null;
	completed_by: string | null;
	deleted: number;
	created_by: string | null;
	created_at: number;
	updated_at: number;
	cat_id: string;
	cat_name: string;
	cat_icon: string;
	cat_sort_order: number;
	cat_created_at: number;
	assigned_user_name: string | null;
}

function toTask(r: TaskJoinedRow, refDateStr: string = getTodayStr()): Task {
	return {
		id: r.id,
		householdId: r.household_id,
		categoryId: r.category_id,
		title: r.title,
		notes: r.notes ?? '',
		assignedTo: r.assigned_to,
		dueDate: r.due_date,
		recurrenceType: r.recurrence_type,
		recurrenceInterval: r.recurrence_interval,
		recurrenceUnit: r.recurrence_unit,
		seasonalMonth: r.seasonal_month,
		seasonalDay: r.seasonal_day,
		isCompleted: Boolean(r.is_completed),
		completedAt: r.completed_at,
		completedBy: r.completed_by,
		deleted: Boolean(r.deleted),
		createdBy: r.created_by,
		createdAt: r.created_at,
		updatedAt: r.updated_at,
		category: {
			id: r.cat_id,
			householdId: r.household_id,
			name: r.cat_name,
			icon: r.cat_icon,
			sortOrder: r.cat_sort_order,
			createdAt: r.cat_created_at
		},
		assignedUserName: r.assigned_user_name ?? null,
		dueStatus: calculateDueStatus(r.due_date, refDateStr)
	};
}

export function countDueTasks(householdId: string, refDateStr: string = getTodayStr()): number {
	const row = db
		.prepare(
			`
		SELECT COUNT(*) AS c
		FROM tasks
		WHERE household_id = ?
		  AND deleted = 0
		  AND is_completed = 0
		  AND due_date IS NOT NULL
		  AND due_date <= ?
	`
		)
		.get(householdId, refDateStr) as { c: number } | undefined;
	return row?.c ?? 0;
}

export function listTasks(householdId: string, refDateStr: string = getTodayStr()): Task[] {
	ensureDefaultCategories(householdId);
	const sql = `
		SELECT
			t.id,
			t.household_id,
			t.category_id,
			t.title,
			t.notes,
			t.assigned_to,
			t.due_date,
			t.recurrence_type,
			t.recurrence_interval,
			t.recurrence_unit,
			t.seasonal_month,
			t.seasonal_day,
			t.is_completed,
			t.completed_at,
			t.completed_by,
			t.deleted,
			t.created_by,
			t.created_at,
			t.updated_at,
			c.id AS cat_id,
			c.name AS cat_name,
			c.icon AS cat_icon,
			c.sort_order AS cat_sort_order,
			c.created_at AS cat_created_at,
			u.name AS assigned_user_name
		FROM tasks t
		JOIN task_categories c ON c.id = t.category_id
		LEFT JOIN users u ON u.id = t.assigned_to
		WHERE t.household_id = ? AND t.deleted = 0 AND t.is_completed = 0
		ORDER BY
			(CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END) ASC,
			t.due_date ASC,
			c.sort_order ASC,
			t.created_at ASC
	`;

	const rows = db.prepare(sql).all(householdId) as unknown as TaskJoinedRow[];
	return rows.map((r) => toTask(r, refDateStr));
}

export function getTask(
	id: string,
	householdId: string,
	refDateStr: string = getTodayStr()
): Task | null {
	const sql = `
		SELECT
			t.id,
			t.household_id,
			t.category_id,
			t.title,
			t.notes,
			t.assigned_to,
			t.due_date,
			t.recurrence_type,
			t.recurrence_interval,
			t.recurrence_unit,
			t.seasonal_month,
			t.seasonal_day,
			t.is_completed,
			t.completed_at,
			t.completed_by,
			t.deleted,
			t.created_by,
			t.created_at,
			t.updated_at,
			c.id AS cat_id,
			c.name AS cat_name,
			c.icon AS cat_icon,
			c.sort_order AS cat_sort_order,
			c.created_at AS cat_created_at,
			u.name AS assigned_user_name
		FROM tasks t
		JOIN task_categories c ON c.id = t.category_id
		LEFT JOIN users u ON u.id = t.assigned_to
		WHERE t.id = ? AND t.household_id = ?
	`;

	const row = db.prepare(sql).get(id, householdId) as unknown as TaskJoinedRow | undefined;
	return row ? toTask(row, refDateStr) : null;
}

export function listCompletedTasks(householdId: string, limit = 50): TaskCompletion[] {
	const sqlCompletions = `
		SELECT
			c.id AS completion_id,
			c.task_id,
			c.household_id,
			c.completed_by,
			u.name AS completed_by_name,
			c.completed_at,
			c.due_date_at_completion,
			c.notes AS completion_notes,
			t.title,
			t.category_id,
			t.notes AS task_notes,
			t.assigned_to,
			t.due_date,
			t.recurrence_type,
			t.recurrence_interval,
			t.recurrence_unit,
			t.seasonal_month,
			t.seasonal_day,
			t.is_completed,
			t.deleted,
			t.created_by,
			t.created_at,
			t.updated_at,
			cat.id AS cat_id,
			cat.name AS cat_name,
			cat.icon AS cat_icon,
			cat.sort_order AS cat_sort_order,
			cat.created_at AS cat_created_at
		FROM task_completions c
		JOIN tasks t ON t.id = c.task_id
		LEFT JOIN task_categories cat ON cat.id = t.category_id
		LEFT JOIN users u ON u.id = c.completed_by
		WHERE c.household_id = ? AND t.deleted = 0
		ORDER BY c.completed_at DESC
		LIMIT ?
	`;

	interface JoinedCompletionRow {
		completion_id: string | null;
		task_id: string;
		household_id: string;
		completed_by: string | null;
		completed_by_name: string | null;
		completed_at: number | null;
		due_date_at_completion: string | null;
		completion_notes: string;
		title: string;
		category_id: string;
		task_notes: string;
		assigned_to: string | null;
		due_date: string | null;
		recurrence_type: TaskRecurrenceType;
		recurrence_interval: number | null;
		recurrence_unit: TaskRecurrenceUnit | null;
		seasonal_month: number | null;
		seasonal_day: number | null;
		is_completed: number;
		deleted: number;
		created_by: string | null;
		created_at: number;
		updated_at: number;
		cat_id: string | null;
		cat_name: string | null;
		cat_icon: string | null;
		cat_sort_order: number | null;
		cat_created_at: number | null;
	}

	const rows = db.prepare(sqlCompletions).all(householdId, limit) as unknown as JoinedCompletionRow[];

	// Fallback für Aufgaben mit is_completed = 1, die keinen task_completions Eintrag haben
	const existingTaskIds = new Set(rows.map((r) => r.task_id));
	const sqlFallback = `
		SELECT
			NULL AS completion_id,
			t.id AS task_id,
			t.household_id,
			t.completed_by,
			u.name AS completed_by_name,
			t.completed_at,
			t.due_date AS due_date_at_completion,
			'' AS completion_notes,
			t.title,
			t.category_id,
			t.notes AS task_notes,
			t.assigned_to,
			t.due_date,
			t.recurrence_type,
			t.recurrence_interval,
			t.recurrence_unit,
			t.seasonal_month,
			t.seasonal_day,
			t.is_completed,
			t.deleted,
			t.created_by,
			t.created_at,
			t.updated_at,
			cat.id AS cat_id,
			cat.name AS cat_name,
			cat.icon AS cat_icon,
			cat.sort_order AS cat_sort_order,
			cat.created_at AS cat_created_at
		FROM tasks t
		LEFT JOIN task_categories cat ON cat.id = t.category_id
		LEFT JOIN users u ON u.id = t.completed_by
		WHERE t.household_id = ? AND t.deleted = 0 AND t.is_completed = 1
		ORDER BY t.completed_at DESC
		LIMIT ?
	`;
	const fallbackRows = db.prepare(sqlFallback).all(householdId, limit) as unknown as JoinedCompletionRow[];
	for (const fr of fallbackRows) {
		if (!existingTaskIds.has(fr.task_id)) {
			rows.push(fr);
			existingTaskIds.add(fr.task_id);
		}
	}

	// Nach completed_at DESC sortieren
	rows.sort((a, b) => (b.completed_at || 0) - (a.completed_at || 0));

	// Deduplizieren nach task_id
	const seenTasks = new Set<string>();
	const dedupedRows: JoinedCompletionRow[] = [];
	for (const r of rows) {
		if (!seenTasks.has(r.task_id)) {
			seenTasks.add(r.task_id);
			dedupedRows.push(r);
		}
		if (dedupedRows.length >= limit) break;
	}

	return dedupedRows.map((r) => ({
		id: r.task_id,
		completionId: r.completion_id || undefined,
		taskId: r.task_id,
		householdId: r.household_id,
		categoryId: r.category_id,
		category: r.cat_id
			? {
					id: r.cat_id,
					householdId: r.household_id,
					name: r.cat_name || '',
					icon: r.cat_icon || 'check-square',
					sortOrder: r.cat_sort_order || 0,
					createdAt: r.cat_created_at || 0
			  }
			: undefined,
		title: r.title,
		taskTitle: r.title,
		notes: r.task_notes ?? '',
		assignedTo: r.assigned_to,
		dueDate: r.due_date,
		dueDateAtCompletion: r.due_date_at_completion,
		recurrenceType: r.recurrence_type,
		recurrenceInterval: r.recurrence_interval,
		recurrenceUnit: r.recurrence_unit,
		seasonalMonth: r.seasonal_month,
		seasonalDay: r.seasonal_day,
		isCompleted: true,
		completedBy: r.completed_by,
		completedByName: r.completed_by_name ?? null,
		completedAt: r.completed_at ?? r.updated_at,
		deleted: Boolean(r.deleted),
		createdBy: r.created_by,
		createdAt: r.created_at,
		updatedAt: r.updated_at
	}));
}

export interface CreateTaskInput {
	id?: string;
	categoryId: string;
	title: string;
	notes?: string;
	assignedTo?: string | null;
	dueDate?: string | null;
	recurrenceType?: TaskRecurrenceType;
	recurrenceInterval?: number | null;
	recurrenceUnit?: TaskRecurrenceUnit | null;
	seasonalMonth?: number | null;
	seasonalDay?: number | null;
	createdBy?: string | null;
}

export function createTask(householdId: string, data: CreateTaskInput): Task {
	const title = (data.title || '').trim();
	if (!title) throw new Error('Titel der Aufgabe ist erforderlich');

	if (!data.categoryId) throw new Error('Kategorie ist erforderlich');
	const cat = db
		.prepare('SELECT id FROM task_categories WHERE id = ? AND household_id = ?')
		.get(data.categoryId, householdId);
	if (!cat) throw new Error('Kategorie nicht gefunden');

	const recurrenceType = data.recurrenceType || 'once';
	let dueDate = data.dueDate ? data.dueDate.trim() : null;

	// Falls saisonal und noch kein due_date gesetzt, berechnen
	if (recurrenceType === 'seasonal' && !dueDate && data.seasonalMonth && data.seasonalDay) {
		dueDate = calculateNextSeasonalDate(data.seasonalMonth, data.seasonalDay);
	}

	const id = (data.id && typeof data.id === 'string' && data.id.trim()) ? data.id.trim() : randomUUID();
	const now = Date.now();

	db.prepare(
		`INSERT INTO tasks (
			id, household_id, category_id, title, notes, assigned_to,
			due_date, recurrence_type, recurrence_interval, recurrence_unit,
			seasonal_month, seasonal_day, is_completed, completed_at,
			completed_by, deleted, created_by, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, 0, ?, ?, ?)`
	).run(
		id,
		householdId,
		data.categoryId,
		title,
		(data.notes ?? '').trim(),
		data.assignedTo ?? null,
		dueDate,
		recurrenceType,
		data.recurrenceInterval ?? null,
		data.recurrenceUnit ?? null,
		data.seasonalMonth ?? null,
		data.seasonalDay ?? null,
		data.createdBy ?? null,
		now,
		now
	);

	broadcastEvent(householdId, { type: 'tasks:updated' });
	return getTask(id, householdId)!;
}

export interface UpdateTaskInput {
	categoryId?: string;
	title?: string;
	notes?: string;
	assignedTo?: string | null;
	dueDate?: string | null;
	recurrenceType?: TaskRecurrenceType;
	recurrenceInterval?: number | null;
	recurrenceUnit?: TaskRecurrenceUnit | null;
	seasonalMonth?: number | null;
	seasonalDay?: number | null;
}

export function updateTask(id: string, householdId: string, data: UpdateTaskInput): Task {
	const current = getTask(id, householdId);
	if (!current) throw new Error('Aufgabe nicht gefunden');

	const title = data.title !== undefined ? data.title.trim() : current.title;
	if (!title) throw new Error('Titel darf nicht leer sein');

	const categoryId = data.categoryId !== undefined ? data.categoryId : current.categoryId;
	const cat = db
		.prepare('SELECT id FROM task_categories WHERE id = ? AND household_id = ?')
		.get(categoryId, householdId);
	if (!cat) throw new Error('Kategorie nicht gefunden');

	const notes = data.notes !== undefined ? data.notes.trim() : current.notes;
	const assignedTo = data.assignedTo !== undefined ? data.assignedTo : current.assignedTo;
	let dueDate = data.dueDate !== undefined ? data.dueDate : current.dueDate;
	const recurrenceType =
		data.recurrenceType !== undefined ? data.recurrenceType : current.recurrenceType;
	const recurrenceInterval =
		data.recurrenceInterval !== undefined ? data.recurrenceInterval : current.recurrenceInterval;
	const recurrenceUnit =
		data.recurrenceUnit !== undefined ? data.recurrenceUnit : current.recurrenceUnit;
	const seasonalMonth =
		data.seasonalMonth !== undefined ? data.seasonalMonth : current.seasonalMonth;
	const seasonalDay = data.seasonalDay !== undefined ? data.seasonalDay : current.seasonalDay;

	if (recurrenceType === 'seasonal' && !dueDate && seasonalMonth && seasonalDay) {
		dueDate = calculateNextSeasonalDate(seasonalMonth, seasonalDay);
	}

	const now = Date.now();
	db.prepare(
		`UPDATE tasks SET
			category_id = ?,
			title = ?,
			notes = ?,
			assigned_to = ?,
			due_date = ?,
			recurrence_type = ?,
			recurrence_interval = ?,
			recurrence_unit = ?,
			seasonal_month = ?,
			seasonal_day = ?,
			updated_at = ?
		WHERE id = ? AND household_id = ?`
	).run(
		categoryId,
		title,
		notes,
		assignedTo,
		dueDate,
		recurrenceType,
		recurrenceInterval,
		recurrenceUnit,
		seasonalMonth,
		seasonalDay,
		now,
		id,
		householdId
	);

	broadcastEvent(householdId, { type: 'tasks:updated' });
	return getTask(id, householdId)!;
}

export function deleteTask(id: string, householdId: string): void {
	const res = db
		.prepare('UPDATE tasks SET deleted = 1, updated_at = ? WHERE id = ? AND household_id = ?')
		.run(Date.now(), id, householdId);
	if (res.changes === 0) throw new Error('Aufgabe nicht gefunden');

	broadcastEvent(householdId, { type: 'tasks:updated' });
}

// ----------------- Recurrence- & Completion-Engine -----------------

export function completeTask(
	taskId: string,
	householdId: string,
	userId: string,
	refDateStr: string = getTodayStr()
): Task {
	const task = db
		.prepare('SELECT * FROM tasks WHERE id = ? AND household_id = ? AND deleted = 0')
		.get(taskId, householdId) as
		| {
				id: string;
				household_id: string;
				category_id: string;
				title: string;
				notes: string;
				assigned_to: string | null;
				due_date: string | null;
				recurrence_type: TaskRecurrenceType;
				recurrence_interval: number | null;
				recurrence_unit: TaskRecurrenceUnit | null;
				seasonal_month: number | null;
				seasonal_day: number | null;
				is_completed: number;
		  }
		| undefined;

	if (!task) throw new Error('Aufgabe nicht gefunden');

	const now = Date.now();
	const completionId = randomUUID();

	// 1. Completion in task_completions eintragen
	db.prepare(
		`INSERT INTO task_completions (
			id, task_id, household_id, completed_by, completed_at, due_date_at_completion, notes
		) VALUES (?, ?, ?, ?, ?, ?, '')`
	).run(completionId, taskId, householdId, userId, now, task.due_date);

	// 2. Nächstes Datum je nach recurrence_type berechnen
	if (task.recurrence_type === 'once') {
		db.prepare(
			`UPDATE tasks SET
				is_completed = 1,
				completed_at = ?,
				completed_by = ?,
				updated_at = ?
			WHERE id = ? AND household_id = ?`
		).run(now, userId, now, taskId, householdId);
	} else if (task.recurrence_type === 'sliding') {
		const interval = Math.max(1, task.recurrence_interval ?? 1);
		const unit = task.recurrence_unit ?? 'days';
		const nextDueDate = addIntervalToDate(refDateStr, interval, unit);

		db.prepare(
			`UPDATE tasks SET
				due_date = ?,
				is_completed = 0,
				completed_at = NULL,
				completed_by = NULL,
				updated_at = ?
			WHERE id = ? AND household_id = ?`
		).run(nextDueDate, now, taskId, householdId);
	} else if (task.recurrence_type === 'fixed') {
		const interval = Math.max(1, task.recurrence_interval ?? 1);
		const unit = task.recurrence_unit ?? 'days';
		let nextDueDate = task.due_date || refDateStr;

		let iterations = 0;
		do {
			nextDueDate = addIntervalToDate(nextDueDate, interval, unit);
			iterations++;
			if (iterations > 1000) break; // Schutz vor Endlosschleife
		} while (nextDueDate < refDateStr);

		db.prepare(
			`UPDATE tasks SET
				due_date = ?,
				is_completed = 0,
				completed_at = NULL,
				completed_by = NULL,
				updated_at = ?
			WHERE id = ? AND household_id = ?`
		).run(nextDueDate, now, taskId, householdId);
	} else if (task.recurrence_type === 'seasonal') {
		const month = task.seasonal_month ?? (task.due_date ? parseInt(task.due_date.slice(5, 7), 10) : 1);
		const day = task.seasonal_day ?? (task.due_date ? parseInt(task.due_date.slice(8, 10), 10) : 1);
		const nextDueDate = calculateNextSeasonalDate(month, day, refDateStr);

		db.prepare(
			`UPDATE tasks SET
				due_date = ?,
				is_completed = 0,
				completed_at = NULL,
				completed_by = NULL,
				updated_at = ?
			WHERE id = ? AND household_id = ?`
		).run(nextDueDate, now, taskId, householdId);
	}

	broadcastEvent(householdId, { type: 'tasks:updated' });
	return getTask(taskId, householdId, refDateStr)!;
}

export function undoCompleteTask(
	idOrTaskId: string,
	householdId: string,
	refDateStr: string = getTodayStr()
): Task {
	interface CompletionRow {
		id: string;
		task_id: string;
		due_date_at_completion: string | null;
	}

	// 1. Letzte Completion per completion_id ODER per task_id ermitteln
	const lastCompletion = db
		.prepare(
			`SELECT id, task_id, due_date_at_completion FROM task_completions
			 WHERE (id = ? OR task_id = ?) AND household_id = ?
			 ORDER BY completed_at DESC, rowid DESC LIMIT 1`
		)
		.get(idOrTaskId, idOrTaskId, householdId) as CompletionRow | undefined;

	const taskId = lastCompletion ? lastCompletion.task_id : idOrTaskId;

	// 2. Task-Eintrag prüfen
	const taskRow = db
		.prepare(`SELECT id, is_completed, due_date FROM tasks WHERE id = ? AND household_id = ? AND deleted = 0`)
		.get(taskId, householdId) as { id: string; is_completed: number; due_date: string | null } | undefined;

	if (!lastCompletion && (!taskRow || taskRow.is_completed === 0)) {
		throw new Error('Keine Erledigung zum Rückgängigmachen gefunden');
	}

	const now = Date.now();
	const restoredDueDate = lastCompletion
		? lastCompletion.due_date_at_completion
		: (taskRow?.due_date ?? null);

	db.prepare(
		`UPDATE tasks SET
			is_completed = 0,
			completed_at = NULL,
			completed_by = NULL,
			due_date = ?,
			updated_at = ?
		WHERE id = ? AND household_id = ?`
	).run(restoredDueDate, now, taskId, householdId);

	if (lastCompletion) {
		db.prepare('DELETE FROM task_completions WHERE id = ?').run(lastCompletion.id);
	}

	broadcastEvent(householdId, { type: 'tasks:updated' });
	return getTask(taskId, householdId, refDateStr)!;
}
