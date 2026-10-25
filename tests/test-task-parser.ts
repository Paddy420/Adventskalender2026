import assert from 'node:assert';
import { parseQuickTaskInput } from '../src/lib/client/tasks/taskParser.ts';
import type { TaskCategory } from '../src/lib/types.ts';

const categories: TaskCategory[] = [
	{ id: 'cat-haushalt', householdId: 'h1', name: 'Haus & Haushalt', icon: 'home', sortOrder: 1, createdAt: 1 },
	{ id: 'cat-garten', householdId: 'h1', name: 'Garten', icon: 'flower', sortOrder: 2, createdAt: 1 },
	{ id: 'cat-auto', householdId: 'h1', name: 'Auto', icon: 'car', sortOrder: 3, createdAt: 1 },
	{ id: 'cat-finanzen', householdId: 'h1', name: 'Finanzen & Papierkram', icon: 'file-text', sortOrder: 4, createdAt: 1 },
	{ id: 'cat-allgemein', householdId: 'h1', name: 'Allgemein', icon: 'check', sortOrder: 5, createdAt: 1 }
];

const members = [
	{ id: 'u-patrick', name: 'Patrick' },
	{ id: 'u-anna', name: 'Anna' }
];

const refDate = '2026-10-25'; // Sonntag

console.log('Testing parseQuickTaskInput...');

// 1. Einfacher Titel
const t1 = parseQuickTaskInput('Bad putzen', categories, members, refDate);
assert.strictEqual(t1.title, 'Bad putzen');
assert.strictEqual(t1.categoryId, 'cat-haushalt');
assert.strictEqual(t1.dueDate, null);
assert.strictEqual(t1.assignedTo, null);
assert.strictEqual(t1.recurrenceType, 'once');

// 2. Datum relativ "morgen"
const t2 = parseQuickTaskInput('Rasen mähen morgen', categories, members, refDate);
assert.strictEqual(t2.title, 'Rasen mähen');
assert.strictEqual(t2.categoryId, 'cat-garten');
assert.strictEqual(t2.dueDate, '2026-10-26');

// 3. Assignee + Wochentag
const t3 = parseQuickTaskInput('Auto waschen am Freitag @Patrick', categories, members, refDate);
assert.strictEqual(t3.title, 'Auto waschen');
assert.strictEqual(t3.categoryId, 'cat-auto');
assert.strictEqual(t3.assignedTo, 'u-patrick');
assert.strictEqual(t3.dueDate, '2026-10-30'); // Freitag nach 2026-10-25 (So)

// 4. Intervall: "alle 2 Wochen"
const t4 = parseQuickTaskInput('Blumen gießen alle 2 Wochen', categories, members, refDate);
assert.strictEqual(t4.title, 'Blumen gießen');
assert.strictEqual(t4.categoryId, 'cat-garten');
assert.strictEqual(t4.recurrenceType, 'sliding');
assert.strictEqual(t4.recurrenceInterval, 2);
assert.strictEqual(t4.recurrenceUnit, 'weeks');

// 5. Hashtag Kategorie
const t5 = parseQuickTaskInput('Reifen wechseln #Auto', categories, members, refDate);
assert.strictEqual(t5.title, 'Reifen wechseln');
assert.strictEqual(t5.categoryId, 'cat-auto');

// 6. Name: Prefix
const t6 = parseQuickTaskInput('Anna: Kuchen backen', categories, members, refDate);
assert.strictEqual(t6.title, 'Kuchen backen');
assert.strictEqual(t6.assignedTo, 'u-anna');

// 7. Absolutes Datum
const t7 = parseQuickTaskInput('Steuererklärung bis 15.11.', categories, members, refDate);
assert.strictEqual(t7.title, 'Steuererklärung');
assert.strictEqual(t7.categoryId, 'cat-finanzen');
assert.strictEqual(t7.dueDate, '2026-11-15');

// 8. Saisonal
const t8 = parseQuickTaskInput('Kühlschrank abtauen im Dezember', categories, members, refDate);
assert.strictEqual(t8.title, 'Kühlschrank abtauen');
assert.strictEqual(t8.categoryId, 'cat-haushalt');
assert.strictEqual(t8.recurrenceType, 'seasonal');
assert.strictEqual(t8.seasonalMonth, 12);
assert.strictEqual(t8.seasonalDay, 1);
assert.strictEqual(t8.dueDate, '2026-12-01');

console.log('✅ Alle Task-Parser Tests erfolgreich bestanden!');
