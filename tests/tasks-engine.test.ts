import { db } from '../src/lib/server/db.ts';
import {
	ensureDefaultCategories,
	listCategories,
	createCategory,
	updateCategory,
	deleteCategory,
	listTasks,
	getTask,
	listCompletedTasks,
	createTask,
	updateTask,
	deleteTask,
	completeTask,
	undoCompleteTask,
	calculateNextSeasonalDate,
	calculateDueStatus,
	addIntervalToDate,
	addDaysToStr
} from '../src/lib/server/tasks.ts';
import { subscribe } from '../src/lib/server/events.ts';
import { randomUUID } from 'node:crypto';

function assert(condition: unknown, msg: string): asserts condition {
	if (!condition) {
		throw new Error(`Assertion failed: ${msg}`);
	}
}

async function runTests() {
	console.log('🚀 Starte Unittests für Tasks-Engine (Strang A)...');

	const testHouseholdId = 'test-hh-' + randomUUID().slice(0, 8);
	const testUserId = 'test-user-' + randomUUID().slice(0, 8);

	// 0. Test Haushalt & User anlegen
	db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(
		testHouseholdId,
		'Test Haushalt Tasks',
		Date.now()
	);
	db.prepare(
		'INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	).run(testUserId, testHouseholdId, 'Max Mustermann', 'max_' + Date.now(), 'hash', Date.now());

	let eventCount = 0;
	let lastEvent = '';
	const unsubscribe = subscribe(testHouseholdId, (event) => {
		eventCount++;
		lastEvent = event;
	});

	try {
		// ---------------------------------------------------------
		// 1. Datum- & Intervall-Helfer
		// ---------------------------------------------------------
		console.log('📌 Test 1: Datums- und Intervall-Berechnungen');

		// addIntervalToDate
		assert(addIntervalToDate('2026-10-10', 5, 'days') === '2026-10-15', 'days addition failed');
		assert(addIntervalToDate('2026-10-10', 2, 'weeks') === '2026-10-24', 'weeks addition failed');
		assert(addIntervalToDate('2026-01-31', 1, 'months') === '2026-02-28', 'months end-of-month clamp failed');
		assert(addIntervalToDate('2026-10-15', 3, 'months') === '2027-01-15', 'months year turnover failed');
		assert(addIntervalToDate('2024-02-29', 1, 'years') === '2025-02-28', 'years leap-year clamp failed');
		assert(addIntervalToDate('2026-05-10', 2, 'years') === '2028-05-10', 'years addition failed');

		// calculateDueStatus
		const refDate = '2026-10-25';
		assert(calculateDueStatus(null, refDate) === 'none', 'null due status should be none');
		assert(calculateDueStatus('2026-10-20', refDate) === 'overdue', 'past date should be overdue');
		assert(calculateDueStatus('2026-10-25', refDate) === 'today', 'same date should be today');
		assert(calculateDueStatus('2026-10-27', refDate) === 'this_week', 'date in 2 days should be this_week');
		assert(calculateDueStatus('2026-11-01', refDate) === 'this_week', 'date in 7 days should be this_week');
		assert(calculateDueStatus('2026-11-05', refDate) === 'later', 'date in 11 days should be later');

		// calculateNextSeasonalDate
		// If today is 2026-05-01, seasonal month 10 day 15 -> 2026-10-15
		assert(
			calculateNextSeasonalDate(10, 15, '2026-05-01') === '2026-10-15',
			'seasonal candidate earlier than refDate should stay in current year'
		);
		// If today is 2026-10-25, seasonal month 10 day 15 -> 2027-10-15
		assert(
			calculateNextSeasonalDate(10, 15, '2026-10-25') === '2027-10-15',
			'seasonal candidate past refDate should advance to next year'
		);
		// If today is 2026-10-15, seasonal month 10 day 15 -> 2027-10-15
		assert(
			calculateNextSeasonalDate(10, 15, '2026-10-15') === '2027-10-15',
			'seasonal candidate exactly on refDate should advance to next year'
		);

		console.log('✅ Test 1 erfolgreich: Datum- und Intervall-Logik fehlerfrei.');

		// ---------------------------------------------------------
		// 2. Kategorien CRUD & Standardbereiche
		// ---------------------------------------------------------
		console.log('📌 Test 2: Standardkategorien & CRUD');

		ensureDefaultCategories(testHouseholdId);
		const defaultCats = listCategories(testHouseholdId);
		assert(defaultCats.length === 5, `Erwartet 5 Standardkategorien, aber es gibt ${defaultCats.length}`);
		assert(defaultCats[0].name === 'Haus & Haushalt' && defaultCats[0].icon === 'home', 'Kategorie 1 inkorrekt');
		assert(defaultCats[1].name === 'Garten' && defaultCats[1].icon === 'flower', 'Kategorie 2 inkorrekt');
		assert(defaultCats[2].name === 'Auto' && defaultCats[2].icon === 'car', 'Kategorie 3 inkorrekt');
		assert(defaultCats[3].name === 'Finanzen & Papierkram' && defaultCats[3].icon === 'file-text', 'Kategorie 4 inkorrekt');
		assert(defaultCats[4].name === 'Allgemein' && defaultCats[4].icon === 'check-square', 'Kategorie 5 inkorrekt');

		// Idempotenz
		ensureDefaultCategories(testHouseholdId);
		assert(listCategories(testHouseholdId).length === 5, 'Idempotenz von ensureDefaultCategories fehlgeschlagen');

		// Custom Category erstellen
		const customCat = createCategory(testHouseholdId, 'Fahrrad & Mobilität', 'bike');
		assert(customCat.id && customCat.name === 'Fahrrad & Mobilität', 'createCategory fehlgeschlagen');
		assert(customCat.sortOrder === 6, 'sortOrder sollte 6 sein');

		// Custom Category aktualisieren
		const updatedCat = updateCategory(customCat.id, testHouseholdId, {
			name: 'Fahrradwerkstatt',
			icon: 'wrench',
			sortOrder: 10
		});
		assert(updatedCat.name === 'Fahrradwerkstatt', 'updateCategory Name fehlgeschlagen');
		assert(updatedCat.icon === 'wrench', 'updateCategory Icon fehlgeschlagen');
		assert(updatedCat.sortOrder === 10, 'updateCategory sortOrder fehlgeschlagen');

		console.log('✅ Test 2 erfolgreich: Kategorien & Defaults funktionieren.');

		// ---------------------------------------------------------
		// 3. Kategorie löschen mit Aufgaben-Verschiebung
		// ---------------------------------------------------------
		console.log('📌 Test 3: Kategorie löschen mit Aufgabenverschiebung');

		// Lege Aufgabe in customCat an
		const taskInCat = createTask(testHouseholdId, {
			categoryId: customCat.id,
			title: 'Kette ölen',
			assignedTo: testUserId
		});
		assert(taskInCat.id, 'Task in Kategorie anlegen fehlgeschlagen');

		// Versuch Kategorie ohne targetCategoryId zu löschen -> muss Fehler werfen
		let failedAsExpected = false;
		try {
			deleteCategory(customCat.id, testHouseholdId);
		} catch (e) {
			failedAsExpected = true;
			assert(
				(e as Error).message.includes('enthält'),
				`Unerwartete Fehlermeldung: ${(e as Error).message}`
			);
		}
		assert(failedAsExpected, 'Löschen einer belegten Kategorie ohne Zielkategorie hätte scheitern müssen!');

		// Kategorie mit targetCategoryId löschen -> Aufgaben werden verschoben
		const generalCat = defaultCats.find((c) => c.name === 'Allgemein')!;
		deleteCategory(customCat.id, testHouseholdId, generalCat.id);

		// Prüfen, ob die Aufgabe jetzt in 'Allgemein' liegt
		const movedTask = getTask(taskInCat.id, testHouseholdId);
		assert(movedTask !== null, 'Aufgabe nicht mehr auffindbar nach Kategorielöschung');
		assert(movedTask.categoryId === generalCat.id, 'Aufgabe wurde nicht in Zielkategorie verschoben');
		assert(movedTask.category?.name === 'Allgemein', 'Kategorie-Join inkorrekt');

		// Prüfen, ob customCat wirklich gelöscht ist
		const catsAfter = listCategories(testHouseholdId);
		assert(!catsAfter.some((c) => c.id === customCat.id), 'Alte Kategorie wurde nicht gelöscht');

		console.log('✅ Test 3 erfolgreich: Aufgabenverschiebung bei Kategorielöschung funktioniert.');

		// ---------------------------------------------------------
		// 4. Recurrence Engine: once
		// ---------------------------------------------------------
		console.log('📌 Test 4: Recurrence-Typ "once"');

		const onceTask = createTask(testHouseholdId, {
			categoryId: generalCat.id,
			title: 'Einmalige Reparatur',
			dueDate: '2026-10-25',
			recurrenceType: 'once'
		});
		assert(!onceTask.isCompleted, 'Task sollte anfangs offen sein');

		// Als erledigt markieren
		const completedOnce = completeTask(onceTask.id, testHouseholdId, testUserId, '2026-10-25');
		assert(completedOnce.isCompleted === true, 'Task sollte als erledigt markiert sein');
		assert(completedOnce.completedBy === testUserId, 'completedBy sollte gesetzt sein');
		assert(completedOnce.completedAt !== null, 'completedAt sollte gesetzt sein');

		// listTasks darf erledigte Aufgaben nicht enthalten
		const openTasks = listTasks(testHouseholdId);
		assert(!openTasks.some((t) => t.id === onceTask.id), 'Erledigter Task darf nicht in listTasks sein');

		// listCompletedTasks muss die Completion auflisten
		const completions = listCompletedTasks(testHouseholdId);
		assert(
			completions.some((c) => c.taskId === onceTask.id && c.taskTitle === 'Einmalige Reparatur'),
			'Completion nicht in listCompletedTasks gefunden'
		);

		// Undo Complete
		const undoneOnce = undoCompleteTask(onceTask.id, testHouseholdId, '2026-10-25');
		assert(undoneOnce.isCompleted === false, 'Task sollte nach Undo wieder offen sein');
		assert(undoneOnce.completedAt === null, 'completedAt sollte null sein');

		// Nach Undo wieder in listTasks
		const openTasksAfterUndo = listTasks(testHouseholdId);
		assert(openTasksAfterUndo.some((t) => t.id === onceTask.id), 'Task sollte nach Undo wieder in listTasks sein');

		console.log('✅ Test 4 erfolgreich: Recurrence "once" + complete + undo.');

		// ---------------------------------------------------------
		// 5. Recurrence Engine: sliding (Gleitendes Intervall)
		// ---------------------------------------------------------
		console.log('📌 Test 5: Recurrence-Typ "sliding"');

		const slidingTask = createTask(testHouseholdId, {
			categoryId: generalCat.id,
			title: 'Kaffeemaschine entkalken',
			dueDate: '2026-10-20', // Ursprünglich fällig vor 5 Tagen
			recurrenceType: 'sliding',
			recurrenceInterval: 14,
			recurrenceUnit: 'days'
		});

		// Complete am 2026-10-25
		// Sliding bedeutet: HEUTE (2026-10-25) + 14 Tage = 2026-11-08!
		const completedSliding = completeTask(slidingTask.id, testHouseholdId, testUserId, '2026-10-25');
		assert(completedSliding.isCompleted === false, 'Sliding Task muss offen bleiben');
		assert(
			completedSliding.dueDate === '2026-11-08',
			`Sliding next due date sollte 2026-11-08 sein, ist aber ${completedSliding.dueDate}`
		);

		// Undo: Soll vorheriges Datum ('2026-10-20') wiederherstellen
		const undoneSliding = undoCompleteTask(slidingTask.id, testHouseholdId, '2026-10-25');
		assert(
			undoneSliding.dueDate === '2026-10-20',
			`Undo sliding sollte ursprüngliches Datum 2026-10-20 wiederherstellen, ist aber ${undoneSliding.dueDate}`
		);

		console.log('✅ Test 5 erfolgreich: Recurrence "sliding" korrekt ab heute berechnet & per Undo reversibel.');

		// ---------------------------------------------------------
		// 6. Recurrence Engine: fixed (Festes Intervall mit Weiterschalten)
		// ---------------------------------------------------------
		console.log('📌 Test 6: Recurrence-Typ "fixed"');

		// Aufgabe war fällig am 2026-10-01 (überfällig) im 1-Wochen-Rhythmus
		// Heute ist 2026-10-25.
		// 2026-10-01 + 7 Tage = 2026-10-08 (< heute)
		// + 7 Tage = 2026-10-15 (< heute)
		// + 7 Tage = 2026-10-22 (< heute)
		// + 7 Tage = 2026-10-29 (>= heute) -> Ziel!
		const fixedTask = createTask(testHouseholdId, {
			categoryId: generalCat.id,
			title: 'Mülltonne rausstellen',
			dueDate: '2026-10-01',
			recurrenceType: 'fixed',
			recurrenceInterval: 1,
			recurrenceUnit: 'weeks'
		});

		const completedFixed = completeTask(fixedTask.id, testHouseholdId, testUserId, '2026-10-25');
		assert(completedFixed.isCompleted === false, 'Fixed Task muss offen bleiben');
		assert(
			completedFixed.dueDate === '2026-10-29',
			`Fixed next due date sollte 2026-10-29 sein, ist aber ${completedFixed.dueDate}`
		);

		// Undo: Stellt '2026-10-01' wieder her
		const undoneFixed = undoCompleteTask(fixedTask.id, testHouseholdId, '2026-10-25');
		assert(
			undoneFixed.dueDate === '2026-10-01',
			`Undo fixed sollte ursprüngliches Datum 2026-10-01 wiederherstellen, ist aber ${undoneFixed.dueDate}`
		);

		// Fall B: Fixed Task fällig heute (2026-10-25), Intervall 2 Wochen -> 2026-11-08
		const fixedTodayTask = createTask(testHouseholdId, {
			categoryId: generalCat.id,
			title: 'Bettwäsche waschen',
			dueDate: '2026-10-25',
			recurrenceType: 'fixed',
			recurrenceInterval: 2,
			recurrenceUnit: 'weeks'
		});
		const completedFixedToday = completeTask(fixedTodayTask.id, testHouseholdId, testUserId, '2026-10-25');
		assert(
			completedFixedToday.dueDate === '2026-11-08',
			`Fixed fällig heute sollte um 2 Wochen weiterschalten auf 2026-11-08, ist ${completedFixedToday.dueDate}`
		);

		console.log('✅ Test 6 erfolgreich: Recurrence "fixed" schaltet exakt bis >= heute weiter & Undo funktioniert.');

		// ---------------------------------------------------------
		// 7. Recurrence Engine: seasonal (Saisonal)
		// ---------------------------------------------------------
		console.log('📌 Test 7: Recurrence-Typ "seasonal"');

		// Fall A: Saisonale Aufgabe im Folgejahr (Monat 4, Tag 15 -> April 15; heute ist Oktober 25)
		const seasonalTaskA = createTask(testHouseholdId, {
			categoryId: generalCat.id,
			title: 'Sommerreifen montieren',
			recurrenceType: 'seasonal',
			seasonalMonth: 4,
			seasonalDay: 15
		});
		// Beim Anlegen ohne dueDate wird nächstes Datum berechnet:
		// Da heute (2026-10-25) NACH 2026-04-15 liegt, ist initialDueDate 2027-04-15
		assert(
			seasonalTaskA.dueDate === '2027-04-15',
			`Saisonal Initialtermin sollte 2027-04-15 sein, ist ${seasonalTaskA.dueDate}`
		);

		// Wenn man sie abschließt:
		const completedSeasonalA = completeTask(seasonalTaskA.id, testHouseholdId, testUserId, '2026-10-25');
		// Da heute vor 2027-04-15 liegt, bleibt sie im aktuellen Zielzyklus oder Folgejahr:
		assert(completedSeasonalA.dueDate !== null, 'Seasonal dueDate darf nicht null sein');

		// Fall B: Stichtag liegt dieses Jahr noch in der Zukunft (z.B. Winterreifen: Monat 11, Tag 15; heute ist 2026-10-25)
		const seasonalTaskB = createTask(testHouseholdId, {
			categoryId: generalCat.id,
			title: 'Winterreifen montieren',
			recurrenceType: 'seasonal',
			seasonalMonth: 11,
			seasonalDay: 15
		});
		assert(
			seasonalTaskB.dueDate === '2026-11-15',
			`Saisonal Initialtermin vor Stichtag sollte dieses Jahr sein: 2026-11-15, ist ${seasonalTaskB.dueDate}`
		);

		// Jetzt schließen wir sie NACH dem Stichtag ab (z. B. am 2026-11-20):
		const completedSeasonalB = completeTask(seasonalTaskB.id, testHouseholdId, testUserId, '2026-11-20');
		assert(
			completedSeasonalB.dueDate === '2027-11-15',
			`Saisonal nach Stichtag sollte ins Folgejahr weiterschalten (2027-11-15), ist ${completedSeasonalB.dueDate}`
		);

		// Undo: Stellt '2026-11-15' wieder her
		const undoneSeasonalB = undoCompleteTask(seasonalTaskB.id, testHouseholdId, '2026-11-20');
		assert(
			undoneSeasonalB.dueDate === '2026-11-15',
			`Undo seasonal sollte 2026-11-15 wiederherstellen, ist ${undoneSeasonalB.dueDate}`
		);

		console.log('✅ Test 7 erfolgreich: Recurrence "seasonal" & Undo funktionieren einwandfrei.');

		// ---------------------------------------------------------
		// 8. Task-Updates & Soft-Delete
		// ---------------------------------------------------------
		console.log('📌 Test 8: Task-Updates & Soft-Delete');

		const updated = updateTask(seasonalTaskB.id, testHouseholdId, {
			title: 'Winterreifen montieren & Luftdruck prüfen',
			notes: 'Drehmoment 120 Nm beachten'
		});
		assert(
			updated.title === 'Winterreifen montieren & Luftdruck prüfen' &&
				updated.notes === 'Drehmoment 120 Nm beachten',
			'updateTask fehlgeschlagen'
		);

		deleteTask(seasonalTaskB.id, testHouseholdId);
		const taskAfterDelete = getTask(seasonalTaskB.id, testHouseholdId);
		assert(taskAfterDelete?.deleted === true, 'Aufgabe sollte als deleted=true markiert sein');

		const openList = listTasks(testHouseholdId);
		assert(!openList.some((t) => t.id === seasonalTaskB.id), 'Gelöschte Aufgabe darf nicht in listTasks sein');

		console.log('✅ Test 8 erfolgreich: Update & Soft-Delete verifiziert.');

		// ---------------------------------------------------------
		// 9. SSE Events
		// ---------------------------------------------------------
		console.log('📌 Test 9: SSE Events Überprüfung');
		assert(eventCount > 0, 'Es hätten SSE Events gesendet werden müssen');
		assert(lastEvent === 'changed' || lastEvent === 'tasks:updated', `Letztes SSE Event war ${lastEvent}`);
		console.log(`✅ Test 9 erfolgreich: ${eventCount} SSE Events registriert.`);

	} finally {
		unsubscribe();

		// Aufräumen
		db.prepare('DELETE FROM task_completions WHERE household_id = ?').run(testHouseholdId);
		db.prepare('DELETE FROM tasks WHERE household_id = ?').run(testHouseholdId);
		db.prepare('DELETE FROM task_categories WHERE household_id = ?').run(testHouseholdId);
		db.prepare('DELETE FROM users WHERE household_id = ?').run(testHouseholdId);
		db.prepare('DELETE FROM households WHERE id = ?').run(testHouseholdId);
	}

	console.log('\n🎉🎉🎉 ALLE TESTS IN tests/tasks-engine.test.ts ERFOLGREICH BESTANDEN! 🎉🎉🎉\n');
}

runTests().catch((err) => {
	console.error('❌ Test fehlgeschlagen:', err);
	process.exit(1);
});
