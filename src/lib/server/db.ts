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
	`,
	`
	CREATE TABLE recipes (
		id TEXT PRIMARY KEY,
		household_id TEXT NOT NULL REFERENCES households(id),
		title TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		source_url TEXT NOT NULL DEFAULT '',
		servings INTEGER NOT NULL DEFAULT 4,
		prep_time_minutes INTEGER,
		ingredients_json TEXT NOT NULL DEFAULT '[]',
		instructions_json TEXT NOT NULL DEFAULT '[]',
		notes TEXT NOT NULL DEFAULT '',
		tags_json TEXT NOT NULL DEFAULT '[]',
		last_cooked_at INTEGER,
		created_by TEXT REFERENCES users(id),
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE INDEX recipes_household ON recipes(household_id, updated_at);

	CREATE TABLE meal_plan_entries (
		id TEXT PRIMARY KEY,
		household_id TEXT NOT NULL REFERENCES households(id),
		date_str TEXT NOT NULL,
		meal_type TEXT NOT NULL DEFAULT 'dinner',
		title TEXT NOT NULL,
		recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
		is_leftover INTEGER NOT NULL DEFAULT 0,
		is_skipped INTEGER NOT NULL DEFAULT 0,
		note TEXT NOT NULL DEFAULT '',
		cooked INTEGER NOT NULL DEFAULT 0,
		created_by TEXT REFERENCES users(id),
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE INDEX meal_plan_household_date ON meal_plan_entries(household_id, date_str);
	`,
	`
	CREATE TABLE assistant_undo_snapshots (
		id TEXT PRIMARY KEY,
		household_id TEXT NOT NULL REFERENCES households(id),
		user_id TEXT NOT NULL REFERENCES users(id),
		summary TEXT NOT NULL,
		snapshot_json TEXT NOT NULL,
		created_at INTEGER NOT NULL
	);
	CREATE INDEX assistant_undo_household ON assistant_undo_snapshots(household_id, created_at);
	`,
	`
	CREATE TABLE task_categories (
		id TEXT PRIMARY KEY,
		household_id TEXT NOT NULL REFERENCES households(id),
		name TEXT NOT NULL,
		icon TEXT NOT NULL DEFAULT 'check-square',
		sort_order INTEGER NOT NULL DEFAULT 0,
		created_at INTEGER NOT NULL
	);
	CREATE INDEX task_categories_household ON task_categories(household_id, sort_order);

	CREATE TABLE tasks (
		id TEXT PRIMARY KEY,
		household_id TEXT NOT NULL REFERENCES households(id),
		category_id TEXT NOT NULL REFERENCES task_categories(id),
		title TEXT NOT NULL,
		notes TEXT NOT NULL DEFAULT '',
		assigned_to TEXT REFERENCES users(id),
		due_date TEXT,
		recurrence_type TEXT NOT NULL DEFAULT 'once',
		recurrence_interval INTEGER,
		recurrence_unit TEXT,
		seasonal_month INTEGER,
		seasonal_day INTEGER,
		is_completed INTEGER NOT NULL DEFAULT 0,
		completed_at INTEGER,
		completed_by TEXT REFERENCES users(id),
		deleted INTEGER NOT NULL DEFAULT 0,
		created_by TEXT REFERENCES users(id),
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE INDEX tasks_household_due ON tasks(household_id, deleted, is_completed, due_date);

	CREATE TABLE task_completions (
		id TEXT PRIMARY KEY,
		task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
		household_id TEXT NOT NULL REFERENCES households(id),
		completed_by TEXT REFERENCES users(id),
		completed_at INTEGER NOT NULL,
		due_date_at_completion TEXT,
		notes TEXT NOT NULL DEFAULT ''
	);
	CREATE INDEX task_completions_household ON task_completions(household_id, completed_at);
	`,
	`
	ALTER TABLE recipes ADD COLUMN cooked_count INTEGER NOT NULL DEFAULT 0;
	CREATE INDEX IF NOT EXISTS meal_plan_entries_recipe ON meal_plan_entries(household_id, recipe_id);
	UPDATE recipes SET cooked_count = (
		SELECT COUNT(*) FROM meal_plan_entries 
		WHERE meal_plan_entries.household_id = recipes.household_id 
		  AND meal_plan_entries.recipe_id = recipes.id 
		  AND meal_plan_entries.cooked = 1 
		  AND meal_plan_entries.is_skipped = 0
	);
	UPDATE recipes SET cooked_count = 1 WHERE cooked_count = 0 AND last_cooked_at IS NOT NULL;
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
