import { db } from './db.ts';
import { publish } from './events.ts';
import { categorize, aiEnabled } from './ai.ts';
import { DEFAULT_CATEGORY, guessCategory, isCategory, normalizeName } from '#lib/categories.ts';
import type { ListItem, ListState, Op, Product } from '#lib/types.ts';

const CHECKED_VISIBLE_MS = 24 * 3600_000;
const PRUNE_RETENTION_MS = 7 * 86400_000;
let lastPruneAt = 0;

function maybePruneOldData() {
	const now = Date.now();
	if (now - lastPruneAt < 6 * 3600_000) return;
	lastPruneAt = now;
	try {
		const cutoff = now - PRUNE_RETENTION_MS;
		db.prepare(
			'DELETE FROM list_items WHERE (deleted = 1 AND updated_at < ?) OR (checked = 1 AND checked_at < ?)'
		).run(cutoff, cutoff);
		db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
	} catch {
		/* ignore cleanup errors */
	}
}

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

interface ProductRow {
	name: string;
	category: string;
	times_bought: number;
	times_added: number;
	last_bought_at: number | null;
	is_staple: number;
	interval_days: number | null;
	default_qty: string;
	hidden: number;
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

const toProduct = (r: ProductRow): Product => ({
	name: r.name,
	category: r.category,
	timesBought: r.times_bought,
	timesAdded: r.times_added,
	lastBoughtAt: r.last_bought_at,
	isStaple: !!r.is_staple,
	intervalDays: r.interval_days,
	defaultQty: r.default_qty || '',
	hidden: !!r.hidden
});

export function getState(householdId: string): ListState {
	maybePruneOldData();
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
				`SELECT name, category, times_bought, times_added, last_bought_at,
				        is_staple, interval_days, default_qty, hidden
				 FROM products WHERE household_id = ? AND hidden = 0
				 ORDER BY is_staple DESC, times_bought DESC, times_added DESC LIMIT 500`
			)
			.all(householdId) as unknown as ProductRow[]
	).map(toProduct);
	return { items, products };
}

export function lookupCategory(householdId: string, name: string): string {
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

export function upsertProduct(
	householdId: string,
	data: {
		name: string;
		originalName?: string;
		category?: string;
		isStaple?: boolean;
		intervalDays?: number | null;
		defaultQty?: string;
	}
) {
	const name = data.name.trim().slice(0, 80);
	if (!name) return;
	const norm = normalizeName(name);
	const origNorm = data.originalName ? normalizeName(data.originalName) : null;
	const category = isCategory(data.category) ? data.category : lookupCategory(householdId, name);
	const isStaple = data.isStaple ? 1 : 0;
	const intervalDays = typeof data.intervalDays === 'number' && data.intervalDays > 0 ? data.intervalDays : null;
	const defaultQty = (data.defaultQty ?? '').trim().slice(0, 30);

	db.exec('BEGIN');
	try {
		let timesBought = 0;
		let timesAdded = 0;
		let lastBoughtAt: number | null = null;

		if (origNorm && origNorm !== norm) {
			const oldRow = db
				.prepare(
					'SELECT times_bought, times_added, last_bought_at FROM products WHERE household_id = ? AND name_norm = ?'
				)
				.get(householdId, origNorm) as
				| { times_bought: number; times_added: number; last_bought_at: number | null }
				| undefined;
			if (oldRow) {
				timesBought = oldRow.times_bought;
				timesAdded = oldRow.times_added;
				lastBoughtAt = oldRow.last_bought_at;
				db.prepare('DELETE FROM products WHERE household_id = ? AND name_norm = ?').run(householdId, origNorm);
			}
		}

		db.prepare(
			`INSERT INTO products (
				household_id, name_norm, name, category, times_bought, times_added, last_bought_at,
				is_staple, interval_days, default_qty, hidden
			)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
			 ON CONFLICT (household_id, name_norm) DO UPDATE SET
			   name = excluded.name,
			   category = excluded.category,
			   times_bought = products.times_bought + excluded.times_bought,
			   times_added = products.times_added + excluded.times_added,
			   last_bought_at = CASE
			     WHEN products.last_bought_at IS NULL THEN excluded.last_bought_at
			     WHEN excluded.last_bought_at IS NULL THEN products.last_bought_at
			     ELSE MAX(products.last_bought_at, excluded.last_bought_at)
			   END,
			   is_staple = excluded.is_staple,
			   interval_days = excluded.interval_days,
			   default_qty = excluded.default_qty,
			   hidden = 0`
		).run(householdId, norm, name, category, timesBought, timesAdded, lastBoughtAt, isStaple, intervalDays, defaultQty);
		db.exec('COMMIT');
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}

	publish(householdId, 'changed');
}

export function toggleProductStaple(householdId: string, name: string): boolean {
	const norm = normalizeName(name);
	const row = db
		.prepare('SELECT is_staple FROM products WHERE household_id = ? AND name_norm = ?')
		.get(householdId, norm) as { is_staple: number } | undefined;
	const next = row && row.is_staple ? 0 : 1;
	if (row) {
		db.prepare('UPDATE products SET is_staple = ?, hidden = 0 WHERE household_id = ? AND name_norm = ?').run(
			next,
			householdId,
			norm
		);
	} else {
		const category = lookupCategory(householdId, name);
		db.prepare(
			`INSERT INTO products (household_id, name_norm, name, category, is_staple, hidden)
			 VALUES (?, ?, ?, ?, 1, 0)`
		).run(householdId, norm, name.trim(), category);
	}
	publish(householdId, 'changed');
	return !!next;
}

export function hideProduct(householdId: string, name: string) {
	const norm = normalizeName(name);
	db.prepare('UPDATE products SET hidden = 1, is_staple = 0 WHERE household_id = ? AND name_norm = ?').run(
		householdId,
		norm
	);
	publish(householdId, 'changed');
}

