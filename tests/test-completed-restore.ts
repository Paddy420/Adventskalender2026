import assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { db } from '../src/lib/server/db.ts';
import {
	ensureDefaultCategories,
	listCategories,
	createTask,
	completeTask,
	undoCompleteTask,
	listCompletedTasks,
	listTasks
} from '../src/lib/server/tasks.ts';

async function testCompletedTasksRestore() {
	console.log('🧪 Teste Wiederherstellung fertiger Aufgaben...');

	const testHouseholdId = `restore-house-${randomUUID().slice(0, 8)}`;
	const testUserId = `user-${randomUUID().slice(0, 8)}`;
	const now = Date.now();

	db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(
		testHouseholdId,
		'Test Haushalt',
		now
	);
	db.prepare(
		'INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	).run(testUserId, testHouseholdId, 'Patrick', `user_${randomUUID().slice(0, 4)}`, 'hash', now);

	ensureDefaultCategories(testHouseholdId);
	const categories = listCategories(testHouseholdId);
	const cat = categories[0];

	// 1. Task anlegen und abschließen
	const task1 = createTask(testHouseholdId, {
		categoryId: cat.id,
		title: 'Wäsche waschen',
		recurrenceType: 'once'
	});

	completeTask(task1.id, testHouseholdId, testUserId);

	// In listTasks darf er nicht mehr sein
	const openTasks1 = listTasks(testHouseholdId);
	assert(!openTasks1.some((t) => t.id === task1.id), 'Task1 darf nicht in openTasks sein');

	// In listCompletedTasks muss er mit ALLEN Frontend-relevanten Feldern vorliegen
	const completed1 = listCompletedTasks(testHouseholdId);
	assert.strictEqual(completed1.length, 1, 'Exakt 1 erledigte Aufgabe erwartet');
	const compItem = completed1[0];

	assert.strictEqual(compItem.id, task1.id, 'compItem.id muss task1.id sein');
	assert.strictEqual(compItem.taskId, task1.id, 'compItem.taskId muss task1.id sein');
	assert.strictEqual(compItem.title, 'Wäsche waschen', 'compItem.title muss befüllt sein');
	assert.strictEqual(compItem.taskTitle, 'Wäsche waschen', 'compItem.taskTitle muss befüllt sein');
	assert.strictEqual(compItem.categoryId, cat.id, 'compItem.categoryId muss korrekt sein');
	assert.ok(compItem.category, 'compItem.category muss vorhanden sein');
	assert.strictEqual(compItem.category?.name, cat.name, 'Category name muss übereinstimmen');
	assert.ok(compItem.completedAt, 'completedAt muss existieren');
	assert.strictEqual(compItem.isCompleted, true, 'isCompleted muss true sein');
	assert.ok(compItem.completionId, 'completionId muss existieren');

	console.log('✅ 1. listCompletedTasks liefert vollständiges Task-Objekt für Frontend');

	// 2. Wiederherstellen über compItem.id (Task-ID)
	const restoredByTaskId = undoCompleteTask(compItem.id, testHouseholdId);
	assert.strictEqual(restoredByTaskId.isCompleted, false, 'Task muss wieder offen sein');
	assert.strictEqual(restoredByTaskId.completedAt, null, 'completedAt muss null sein');

	const openTasks2 = listTasks(testHouseholdId);
	assert(openTasks2.some((t) => t.id === task1.id), 'Task1 muss wieder in openTasks sein');

	const completed2 = listCompletedTasks(testHouseholdId);
	assert.strictEqual(completed2.length, 0, 'completedTasks muss nach Wiederherstellung leer sein');

	console.log('✅ 2. Wiederherstellung über Task-ID erfolgreich');

	// 3. Task erneut abschließen und über completionId wiederherstellen
	completeTask(task1.id, testHouseholdId, testUserId);
	const completed3 = listCompletedTasks(testHouseholdId);
	assert.strictEqual(completed3.length, 1);
	const completionId = completed3[0].completionId!;
	assert.ok(completionId, 'completionId muss existieren');

	// Undo über completionId
	const restoredByCompId = undoCompleteTask(completionId, testHouseholdId);
	assert.strictEqual(restoredByCompId.id, task1.id);
	assert.strictEqual(restoredByCompId.isCompleted, false);

	const openTasks3 = listTasks(testHouseholdId);
	assert(openTasks3.some((t) => t.id === task1.id), 'Task1 muss nach Undo über completionId offen sein');

	console.log('✅ 3. Wiederherstellung über completionId erfolgreich');

	// 4. Task mit is_completed = 1 OHNE task_completions Eintrag wiederherstellen (Fallback)
	const taskLegacy = createTask(testHouseholdId, {
		categoryId: cat.id,
		title: 'Legacy Aufgabe',
		recurrenceType: 'once'
	});
	db.prepare('UPDATE tasks SET is_completed = 1, completed_at = ? WHERE id = ?').run(Date.now(), taskLegacy.id);

	// Muss in listCompletedTasks auftauchen
	const completed4 = listCompletedTasks(testHouseholdId);
	assert(completed4.some((c) => c.id === taskLegacy.id), 'Legacy Task muss in listCompletedTasks sein');

	// Und per undo wiederhergestellt werden können
	const restoredLegacy = undoCompleteTask(taskLegacy.id, testHouseholdId);
	assert.strictEqual(restoredLegacy.isCompleted, false);
	assert.strictEqual(restoredLegacy.completedAt, null);

	const openTasks4 = listTasks(testHouseholdId);
	assert(openTasks4.some((t) => t.id === taskLegacy.id), 'Legacy Task muss in openTasks sein');

	console.log('✅ 4. Fallback-Wiederherstellung für Tasks ohne task_completions erfolgreich');

	console.log('🎉 Alle Wiederherstellungs-Tests erfolgreich bestanden!');
}

testCompletedTasksRestore();
