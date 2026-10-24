import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const DATA_DIR = process.env.DATA_DIR || join(process.cwd(), 'data');
mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(join(DATA_DIR, 'haushalt.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

// Einfache, fortlaufende Migrationen. Neue Schritte nur hinten anhängen.
const MIGRATIONS: string[] = [
	`
	CREATE TABLE households (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		created_at INTEGER NOT NULL
	);
	CREATE TABLE users (
		id TEXT PRIMARY KEY,
		household_id TEXT NOT NULL REFERENCES households(id),
		name TEXT NOT NULL,
		username TEXT NOT NULL UNIQUE,
		password_hash TEXT NOT NULL,
		created_at INTEGER NOT NULL
	);
	CREATE TABLE sessions (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		expires_at INTEGER NOT NULL
	);
	CREATE TABLE products (
		household_id TEXT NOT NULL REFERENCES households(id),
		name_norm TEXT NOT NULL,
		name TEXT NOT NULL,
		category TEXT NOT NULL,
		times_added INTEGER NOT NULL DEFAULT 0,
		times_bought INTEGER NOT NULL DEFAULT 0,
		last_bought_at INTEGER,
		PRIMARY KEY (household_id, name_norm)
	);
	CREATE TABLE list_items (
		id TEXT PRIMARY KEY,
		household_id TEXT NOT NULL REFERENCES households(id),
		name TEXT NOT NULL,
		qty TEXT NOT NULL DEFAULT '',
		category TEXT NOT NULL,
		checked INTEGER NOT NULL DEFAULT 0,
		checked_at INTEGER,
		deleted INTEGER NOT NULL DEFAULT 0,
		created_by TEXT REFERENCES users(id),
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE INDEX list_items_household ON list_items(household_id, deleted);
	`,
	`
	ALTER TABLE products ADD COLUMN is_staple INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE products ADD COLUMN interval_days INTEGER;
	ALTER TABLE products ADD COLUMN default_qty TEXT NOT NULL DEFAULT '';
	ALTER TABLE products ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
	`
];

db.exec('CREATE TABLE IF NOT EXISTS _migrations (version INTEGER NOT NULL)');
const row = db.prepare('SELECT MAX(version) AS v FROM _migrations').get() as { v: number | null };
let version = row?.v ?? 0;
for (; version < MIGRATIONS.length; version++) {
	db.exec('BEGIN');
	try {
		db.exec(MIGRATIONS[version]);
		db.prepare('INSERT INTO _migrations (version) VALUES (?)').run(version + 1);
		db.exec('COMMIT');
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}
}
