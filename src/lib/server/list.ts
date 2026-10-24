import { db } from './db';
import { publish } from './events';
import { categorize, aiEnabled } from './ai';
import { DEFAULT_CATEGORY, guessCategory, isCategory, normalizeName } from '#lib/categories.ts';
import type { ListItem, ListState, Op, Product } from '#lib/types.ts';

const CHECKED_VISIBLE_MS = 24 * 3600_000;

interface Row {
	id: string;
	name: string;
	qty: string;
	category: string;
	checked: number;
	checked_at: number | null;
	created_by: string | null;
	created_at: number;
	updated_at: number;
}

const toItem = (r: Row): ListItem => ({
	id: r.id,
	name: r.name,
	qty: r.qty,
	category: r.category,
	checked: !!r.checked,
	checkedAt: r.checked_at,
	createdBy: r.created_by,
	createdAt: r.created_at,
	updatedAt: r.updated_at
});

export function getState(householdId: string): ListState {
	const since = Date.now() - CHECKED_VISIBLE_MS;
	const items = (
		db
			.prepare(
				`SELECT * FROM list_items WHERE household_id = ? AND deleted = 0
				 AND (checked = 0 OR checked_at >= ?) ORDER BY created_at`
			)
			.all(householdId, since) as unknown as Row[]
	).map(toItem);
	const products = (
		db
			.prepare(
				`SELECT name, category, times_bought AS timesBought, last_bought_at AS lastBoughtAt
				 FROM products WHERE household_id = ? ORDER BY times_added + times_bought DESC LIMIT 500`
			)
			.all(householdId) as unknown as Product[]
	);
	return { items, products };
}

function lookupCategory(householdId: string, name: string): string {
	const p = db
		.prepare('SELECT category FROM products WHERE household_id = ? AND name_norm = ?')
		.get(householdId, normalizeName(name)) as { category: string } | undefined;
	return p?.category ?? guessCategory(name) ?? DEFAULT_CATEGORY;
}

function rememberProduct(householdId: string, name: string, category: string, field: 'times_added' | 'times_bought') {
	const now = Date.now();
	db.prepare(
		`INSERT INTO products (household_id, name_norm, name, category, ${field}, last_bought_at)
		 VALUES (?, ?, ?, ?, 1, ?)
		 ON CONFLICT (household_id, name_norm) DO UPDATE SET
		   name = excluded.name, category = excluded.category, ${field} = ${field} + 1
		   ${field === 'times_bought' ? ', last_bought_at = excluded.last_bought_at' : ''}`
	).run(householdId, normalizeName(name), name, category, field === 'times_bought' ? now : null);
}

function getRow(householdId: string, id: string) {
	return db.prepare('SELECT * FROM list_items WHERE id = ? AND household_id = ?').get(id, householdId) as
		| (Row & { deleted: number })
		| undefined;
}

/** Wendet Client-Operationen idempotent an (Last-Write-Wins pro Artikel). */
export function applyOps(householdId: string, userId: string, ops: Op[]) {
	const toCategorize: { id: string; name: string }[] = [];
	db.exec('BEGIN');
	try {
		for (const op of ops) {
			if (!op || typeof op.id !== 'string' || typeof op.at !== 'number') continue;
			const at = Math.min(op.at, Date.now());
			const row = getRow(householdId, op.id);
			if (op.type === 'add') {
				if (row) continue; // bereits angewendet
				const name = String(op.name ?? '').trim().slice(0, 80);
				if (!name) continue;
				const category = isCategory(op.category) ? op.category : lookupCategory(householdId, name);
				db.prepare(
					`INSERT INTO list_items (id, household_id, name, qty, category, created_by, created_at, updated_at)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
				).run(op.id, householdId, name, String(op.qty ?? '').slice(0, 30), category, userId, at, at);
				rememberProduct(householdId, name, category, 'times_added');
				if (category === DEFAULT_CATEGORY) toCategorize.push({ id: op.id, name });
				continue;
			}
			if (!row || row.updated_at > at) continue;
			if (op.type === 'update') {
				const name = op.name !== undefined ? String(op.name).trim().slice(0, 80) || row.name : row.name;
				const qty = op.qty !== undefined ? String(op.qty).slice(0, 30) : row.qty;
				const category = isCategory(op.category) ? op.category : row.category;
				db.prepare('UPDATE list_items SET name = ?, qty = ?, category = ?, updated_at = ? WHERE id = ?').run(
					name, qty, category, at, op.id
				);
				// Korrigierte Warengruppe für die Zukunft merken.
				if (isCategory(op.category) || name !== row.name) {
					db.prepare(
						`INSERT INTO products (household_id, name_norm, name, category) VALUES (?, ?, ?, ?)
						 ON CONFLICT (household_id, name_norm) DO UPDATE SET category = excluded.category, name = excluded.name`
					).run(householdId, normalizeName(name), name, category);
				}
			} else if (op.type === 'check') {
				db.prepare('UPDATE list_items SET checked = ?, checked_at = ?, updated_at = ? WHERE id = ?').run(
					op.checked ? 1 : 0, op.checked ? at : null, at, op.id
				);
				if (op.checked && !row.checked) rememberProduct(householdId, row.name, row.category, 'times_bought');
			} else if (op.type === 'delete') {
				db.prepare('UPDATE list_items SET deleted = 1, updated_at = ? WHERE id = ?').run(at, op.id);
			}
		}
		db.exec('COMMIT');
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}
	publish(householdId, 'changed');
	if (toCategorize.length && aiEnabled()) void categorizeLater(householdId, toCategorize);
}

async function categorizeLater(householdId: string, items: { id: string; name: string }[]) {
	try {
		const result = await categorize(items.map((i) => i.name));
		let changed = false;
		for (const { id, name } of items) {
			const cat = result[name];
			if (!cat || cat === DEFAULT_CATEGORY) continue;
			const r = db
				.prepare(`UPDATE list_items SET category = ? WHERE id = ? AND category = ?`)
				.run(cat, id, DEFAULT_CATEGORY);
			db.prepare(
				`UPDATE products SET category = ? WHERE household_id = ? AND name_norm = ? AND category = ?`
			).run(cat, householdId, normalizeName(name), DEFAULT_CATEGORY);
			if (r.changes) changed = true;
		}
		if (changed) publish(householdId, 'changed');
	} catch (e) {
		console.error('KI-Kategorisierung fehlgeschlagen:', e);
	}
}
