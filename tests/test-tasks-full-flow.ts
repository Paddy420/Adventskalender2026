import assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { db } from '../src/lib/server/db.ts';
import {
	ensureDefaultCategories,
	listCategories,
	createCategory,
	updateCategory,
	deleteCategory,
	listTasks,
	createTask,
	updateTask,
	deleteTask,
	completeTask,
	undoCompleteTask,
	listCompletedTasks,
	countDueTasks,
	getTodayStr,
	addDaysToStr
} from '../src/lib/server/tasks.ts';
import {
	executeTaskCreateDirect,
	executeTaskCompleteDirect,
	executeTaskDeleteDirect,
	executeTaskListDirect,
	undoLastAction
} from '../src/lib/server/assistant-actions.ts';
import { getActiveTasks } from '../src/lib/server/assistant-context.ts';

async function runFullTasksE2ETest() {
	console.log('🚀 Starte End-to-End Test für das Aufgaben-Modul (v3)...');

	const householdId = `e2e-house-${randomUUID().slice(0, 8)}`;
	const user1Id = `user1-${randomUUID().slice(0, 8)}`;
	const user2Id = `user2-${randomUUID().slice(0, 8)}`;
	const now = Date.now();
	const today = getTodayStr();

	// 1. Haushalt & Nutzer anlegen
	db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(
		householdId,
		'Test Haushalt',
		now
	);
	db.prepare(
		'INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	).run(user1Id, householdId, 'Patrick', `patrick_${randomUUID().slice(0, 4)}`, 'hash', now);
	db.prepare(
		'INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	).run(user2Id, householdId, 'Maria', `maria_${randomUUID().slice(0, 4)}`, 'hash', now);

	console.log(`✅ 1. Test-Haushalt initialisiert mit Patrick (${user1Id}) und Maria (${user2Id})`);

	// 2. Standard-Kategorien anlegen
	ensureDefaultCategories(householdId);
	const initialCategories = listCategories(householdId);
	assert.strictEqual(initialCategories.length, 5, 'Es müssen exakt 5 Standardkategorien existieren');
	const gartenCat = initialCategories.find((c) => c.name === 'Garten')!;
	const hausCat = initialCategories.find((c) => c.name === 'Haus & Haushalt')!;
	const autoCat = initialCategories.find((c) => c.name === 'Auto')!;
	assert.ok(gartenCat && hausCat && autoCat, 'Standardkategorien müssen vorhanden sein');
	console.log('✅ 2. Standard-Kategorien erfolgreich geprüft');

	// 3. Aufgaben mit unterschiedlichen Rhythmen und Zuweisungen anlegen
	// Task 1: Einmalig, heute fällig, Patrick zugewiesen
	const task1 = createTask(householdId, {
		categoryId: hausCat.id,
		title: 'Müll rausbringen',
		assignedTo: user1Id,
		dueDate: today,
		recurrenceType: 'once',
		notes: 'Biomüll nicht vergessen'
	});

	// Task 2: Gleitend alle 2 Wochen, überfällig (gestern), Maria zugewiesen
	const yesterday = addDaysToStr(today, -1);
	const task2 = createTask(householdId, {
		categoryId: gartenCat.id,
		title: 'Rasen mähen',
		assignedTo: user2Id,
		dueDate: yesterday,
		recurrenceType: 'sliding',
		recurrenceInterval: 2,
		recurrenceUnit: 'weeks',
		notes: 'Fangkorb leeren'
	});

	// Task 3: Fest alle 1 Monate, Zukunft (+10 Tage), nicht zugewiesen
	const futureDate = addDaysToStr(today, 10);
	const task3 = createTask(householdId, {
		categoryId: autoCat.id,
		title: 'Reifendruck prüfen',
		assignedTo: null,
		dueDate: futureDate,
		recurrenceType: 'fixed',
		recurrenceInterval: 1,
		recurrenceUnit: 'months'
	});

	// Task 4: Saisonal (Oktober am 15.), ohne Zuweisung
	const task4 = createTask(householdId, {
		categoryId: autoCat.id,
		title: 'Winterreifen aufziehen',
		assignedTo: null,
		recurrenceType: 'seasonal',
		seasonalMonth: 10,
		seasonalDay: 15
	});

	console.log('✅ 3. Aufgaben mit allen 4 Recurrence-Typen erfolgreich angelegt');

	// 4. Fälligkeits-Zähler (Badge) prüfen
	const dueCount = countDueTasks(householdId, today);
	assert.strictEqual(dueCount, 2, 'Task 1 (heute) und Task 2 (überfällig) müssen als fällig zählen');
	console.log(`✅ 4. Badge-Zähler korrekt: ${dueCount} Aufgaben fällig (überfällig + heute)`);

	// 5. Aufgaben abrufen & Filterung testen
	const allTasks = listTasks(householdId, today);
	assert.strictEqual(allTasks.length, 4, 'Es müssen 4 aktive Aufgaben existieren');

	const patrickTasks = allTasks.filter((t) => t.assignedTo === user1Id);
	assert.strictEqual(patrickTasks.length, 1, 'Patrick hat 1 zugewiesene Aufgabe');

	const mariaTasks = allTasks.filter((t) => t.assignedTo === user2Id);
	assert.strictEqual(mariaTasks.length, 1, 'Maria hat 1 zugewiesene Aufgabe');

	const unassignedTasks = allTasks.filter((t) => !t.assignedTo);
	assert.strictEqual(unassignedTasks.length, 2, '2 Aufgaben sind unzugewiesen');

	console.log('✅ 5. Personen-Filterung erfolgreich verifiziert');

	// 6. Abhaken & Wiederholungsberechnung testen
	// Task 1 (once) abhaken: muss beendet sein
	const completed1 = completeTask(task1.id, householdId, user1Id);
	assert.strictEqual(completed1.isCompleted, true, 'Task 1 muss erledigt sein');
	assert.strictEqual(countDueTasks(householdId, today), 1, 'Jetzt darf nur noch 1 Aufgabe fällig sein');

	// Task 2 (sliding 2 weeks ab heute) abhaken:
	const completed2 = completeTask(task2.id, householdId, user2Id);
	assert.strictEqual(completed2.isCompleted, false, 'Wiederkehrende Aufgabe bleibt aktiv');
	const expectedNextDate = addDaysToStr(today, 14);
	assert.strictEqual(completed2.dueDate, expectedNextDate, 'Nächstes Datum muss heute + 14 Tage sein');
	console.log(`✅ 6. Gleitende Wiederholung erfolgreich: Nächster Termin = ${completed2.dueDate}`);

	// 7. Undo-Funktion testen
	undoCompleteTask(task1.id, householdId);
	const restoredTask1 = listTasks(householdId, today).find((t) => t.id === task1.id);
	assert.ok(restoredTask1, 'Task 1 muss nach Undo wieder aktiv sein');
	assert.strictEqual(restoredTask1?.isCompleted, false, 'Task 1 darf nicht als erledigt markiert sein');
	console.log('✅ 7. Undo-Funktion erfolgreich verifiziert');

	// 8. Kategorie-Verwaltung & sicheres Löschen mit Aufgaben-Umzug testen
	const newCat = createCategory(householdId, 'Küche & Vorrat', 'utensils');
	assert.strictEqual(newCat.name, 'Küche & Vorrat');
	assert.strictEqual(newCat.icon, 'utensils');

	// Aufgabe in die neue Kategorie legen
	const taskInNewCat = createTask(householdId, {
		categoryId: newCat.id,
		title: 'Kühlschrank abtauen',
		recurrenceType: 'once'
	});

	// Löschen OHNE targetCategoryId muss fehlschlagen
	let blocked = false;
	try {
		deleteCategory(newCat.id, householdId);
	} catch (e: any) {
		blocked = true;
	}
	assert.ok(blocked, 'Kategorie mit Aufgaben darf ohne Zielbereich nicht gelöscht werden');

	// Löschen MIT Umzug in 'Haus & Haushalt'
	deleteCategory(newCat.id, householdId, hausCat.id);
	const tasksAfterMove = listTasks(householdId, today);
	const movedTask = tasksAfterMove.find((t) => t.id === taskInNewCat.id);
	assert.strictEqual(movedTask?.categoryId, hausCat.id, 'Aufgabe muss in Haus & Haushalt umgezogen sein');
	console.log('✅ 8. Kategorie-Löschung mit sicherem Aufgaben-Umzug erfolgreich verifiziert');

	// 9. Universal Assistant Tools auf Aufgaben testen
	const aiCreated = executeTaskCreateDirect(householdId, user1Id, [
		{
			title: 'Fenster putzen im Frühling',
			categoryName: 'Haus & Haushalt',
			dueDate: '2026-11-15',
			assignedTo: 'Patrick',
			notes: 'Streifenfrei!'
		}
	]);
	assert.ok(aiCreated.undoId, 'Assistent muss Undo-ID zurückgeben');

	const activeFromContext = getActiveTasks(householdId, today);
	const foundAiTask = activeFromContext.find((t) => t.title === 'Fenster putzen im Frühling');
	assert.ok(foundAiTask, 'Neu erstellte Aufgabe muss im Assistenten-Kontext auftauchen');

	// Assistent vollständige Liste abfragen
	const listResult = executeTaskListDirect(householdId);
	assert.ok(listResult.length >= 4, 'Assistent muss alle Aufgaben auflisten');

	// Assistent erledigt Aufgabe & Undo
	const aiComplete = executeTaskCompleteDirect(householdId, user1Id, [
		{ id: foundAiTask.id }
	]);
	assert.ok(aiComplete.undoId, 'Assistent muss Undo-ID nach Erledigung zurückgeben');

	const undoResult = undoLastAction(householdId, aiComplete.undoId!);
	assert.ok(undoResult.ok, 'Undo über Assistent muss erfolgreich sein');
	console.log('✅ 9. Universal Assistant Actions & Undo erfolgreich verifiziert');

	console.log('\n🎉🎉🎉 ALLE E2E INTEGRATIONSTESTS FÜR V3 AUFGABEN BESTANDEN! 🎉🎉🎉\n');
}

runFullTasksE2ETest().catch((err) => {
	console.error('❌ Fehler im E2E Test:', err);
	process.exit(1);
});
