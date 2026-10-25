import assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { db } from '../src/lib/server/db.ts';
import {
	parseTaskFromText,
	aiEnabled
} from '../src/lib/server/ai.ts';
import {
	executeTaskCreateDirect,
	executeTaskCompleteDirect,
	executeTaskDeleteDirect,
	executeTaskList,
	undoLastAction,
	calculateNextDueDate
} from '../src/lib/server/assistant-actions.ts';
import {
	getAssistantContext,
	buildAssistantSystemPrompt
} from '../src/lib/server/assistant-context.ts';

async function runTests() {
	console.log('=== Strand B Verifikation startet ===');

	// 1. Setup Test-Daten
	const householdId = 'test-household-' + randomUUID();
	const userId = 'test-user-' + randomUUID();
	const now = Date.now();

	db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(householdId, 'Test Haushalt', now);
	db.prepare('INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
		userId,
		householdId,
		'Patrick',
		'patrick_' + Date.now(),
		'hash',
		now
	);

	console.log('✓ Haushalt und Test-User angelegt');

	// 2. Test calculateNextDueDate
	const nextSliding = calculateNextDueDate('sliding', 2, 'weeks', null, null, '2026-10-25');
	assert.ok(nextSliding, 'Next sliding due date should be calculated');
	console.log('✓ calculateNextDueDate sliding:', nextSliding);

	const nextSeasonal = calculateNextDueDate('seasonal', null, null, 10, 15, null);
	assert.ok(nextSeasonal, 'Next seasonal due date should be calculated');
	console.log('✓ calculateNextDueDate seasonal:', nextSeasonal);

	// 3. Test Task Creation & List
	console.log('Testing Task Creation & Undo...');
	const createRes = executeTaskCreateDirect(householdId, userId, [
		{
			title: 'Rasen mähen',
			categoryName: 'Garten',
			dueDate: '2026-10-30',
			assignedToName: 'Patrick',
			recurrence: { type: 'sliding', interval: 2, unit: 'weeks' },
			notes: 'Rasenmäher steht im Schuppen'
		}
	]);

	assert.ok(createRes.undoId, 'Undo ID must be returned on creation');
	const taskList1 = executeTaskList(householdId);
	assert.strictEqual(taskList1.length, 1, 'Task should be listed');
	assert.strictEqual(taskList1[0].title, 'Rasen mähen');
	assert.strictEqual(taskList1[0].categoryName, 'Garten');
	assert.strictEqual(taskList1[0].assignedUserName, 'Patrick');
	console.log('✓ Task erfolgreich erstellt:', taskList1[0]);

	// 4. Test Undo Creation
	const undoRes1 = undoLastAction(householdId, createRes.undoId!);
	assert.strictEqual(undoRes1.ok, true, 'Undo should succeed');
	const taskListAfterUndo = executeTaskList(householdId);
	assert.strictEqual(taskListAfterUndo.length, 0, 'Task should be removed after undo');
	console.log('✓ Undo nach Erstellung erfolgreich');

	// 5. Test Once Task Completion & Undo
	console.log('Testing Task Completion & Undo...');
	const createOnce = executeTaskCreateDirect(householdId, userId, [
		{
			title: 'Müll rausbringen',
			categoryName: 'Haus & Haushalt',
			dueDate: '2026-10-25',
			recurrence: { type: 'once' }
		}
	]);
	const taskId = executeTaskList(householdId)[0].id;

	const completeRes = executeTaskCompleteDirect(householdId, userId, [{ id: taskId }]);
	assert.ok(completeRes.undoId, 'Undo ID returned on complete');
	const listAfterComp = executeTaskList(householdId);
	assert.strictEqual(listAfterComp.length, 0, 'Completed once task should no longer be active');

	const compRow = db.prepare('SELECT * FROM task_completions WHERE task_id = ?').get(taskId) as any;
	assert.ok(compRow, 'task_completions row must exist');

	// Undo Completion
	const undoComp = undoLastAction(householdId, completeRes.undoId!);
	assert.strictEqual(undoComp.ok, true, 'Undo complete should succeed');
	const listRestored = executeTaskList(householdId);
	assert.strictEqual(listRestored.length, 1, 'Task should be active again');
	const compRowAfterUndo = db.prepare('SELECT * FROM task_completions WHERE task_id = ?').get(taskId) as any;
	assert.ok(!compRowAfterUndo, 'task_completions row should be removed after undo');
	console.log('✓ Task-Erledigung & Undo erfolgreich');

	// 6. Test Recurring Task Completion (sliding)
	console.log('Testing Recurring Task Completion...');
	const createRec = executeTaskCreateDirect(householdId, userId, [
		{
			title: 'Wasserfilter wechseln',
			categoryName: 'Haus & Haushalt',
			dueDate: '2026-10-25',
			recurrence: { type: 'sliding', interval: 1, unit: 'months' }
		}
	]);
	const recTaskId = executeTaskList(householdId).find((t) => t.title === 'Wasserfilter wechseln')!.id;
	const completeRecRes = executeTaskCompleteDirect(householdId, userId, [{ id: recTaskId }]);
	const recTaskAfter = db.prepare('SELECT * FROM tasks WHERE id = ?').get(recTaskId) as any;
	assert.strictEqual(recTaskAfter.is_completed, 0, 'Recurring task stays active (is_completed=0)');
	assert.ok(recTaskAfter.due_date > '2026-10-25', 'Due date moved forward');
	console.log('✓ Wiederkehrende Aufgabe weitergerückt auf:', recTaskAfter.due_date);

	// Undo Recurring completion
	const undoRecComp = undoLastAction(householdId, completeRecRes.undoId!);
	assert.strictEqual(undoRecComp.ok, true);
	const recTaskRestored = db.prepare('SELECT * FROM tasks WHERE id = ?').get(recTaskId) as any;
	assert.strictEqual(recTaskRestored.due_date, '2026-10-25', 'Due date restored to original');
	console.log('✓ Wiederkehrende Aufgabe Undo erfolgreich');

	// 7. Test Task Deletion & Undo
	console.log('Testing Task Deletion & Undo...');
	const delRes = executeTaskDeleteDirect(householdId, userId, [{ id: taskId }]);
	const afterDel = executeTaskList(householdId).find((t) => t.id === taskId);
	assert.ok(!afterDel, 'Deleted task not in active list');
	const undoDel = undoLastAction(householdId, delRes.undoId!);
	assert.strictEqual(undoDel.ok, true);
	const afterUndoDel = executeTaskList(householdId).find((t) => t.id === taskId);
	assert.ok(afterUndoDel, 'Task restored after deletion undo');
	console.log('✓ Task-Löschung & Undo erfolgreich');

	// 8. Test Assistant Context & System Prompt
	console.log('Testing Assistant Context & Prompt...');
	// Add an overdue task
	executeTaskCreateDirect(householdId, userId, [
		{
			title: 'Überfällige Rechnung zahlen',
			categoryName: 'Finanzen & Papierkram',
			dueDate: '2026-10-01'
		}
	]);

	const ctx = getAssistantContext(householdId);
	assert.ok(ctx.tasks.length >= 2, 'Context should contain tasks');
	const overdue = ctx.tasks.find((t) => t.title === 'Überfällige Rechnung zahlen');
	assert.ok(overdue, 'Overdue task must be in context');
	assert.strictEqual(overdue.dueStatus, 'overdue');

	const prompt = buildAssistantSystemPrompt(ctx);
	assert.ok(prompt.includes('HAUSHALTSAUFGABEN'), 'Prompt must have HAUSHALTSAUFGABEN section');
	assert.ok(prompt.includes('Überfällige Rechnung zahlen'), 'Prompt must list overdue task');
	assert.ok(prompt.includes('taskCreate'), 'Prompt must explain task rules');
	console.log('✓ Assistent-Kontext & System-Prompt enthält Aufgaben und Regeln');

	// 9. Test Gemini KI Task Parsing (falls KI enabled)
	if (aiEnabled()) {
		console.log('Testing Gemini Task Parsing via parseTaskFromText...');
		const parsed1 = await parseTaskFromText(
			'Erinnere mich morgen daran, das Auto in die Werkstatt zu bringen. Patrick soll das machen.',
			'2026-10-25'
		);
		console.log('Parsed Task 1:', parsed1);
		assert.ok(parsed1.title.length > 0, 'Title extracted');
		assert.strictEqual(parsed1.dueDate, '2026-10-26', 'Due date for "morgen" should be 2026-10-26');
		assert.ok(parsed1.assignedToName?.includes('Patrick'), 'Assigned to Patrick');

		const parsed2 = await parseTaskFromText(
			'Jeden Monat am 1. die Heizung überprüfen und entlüften',
			'2026-10-25'
		);
		console.log('Parsed Task 2:', parsed2);
		assert.ok(parsed2.recurrence.type === 'fixed' || parsed2.recurrence.type === 'sliding');
		assert.ok(parsed2.recurrence.unit === 'months' || parsed2.recurrence.interval === 1);
		console.log('✓ KI-Aufgaben-Erkennung mit relativer Datumsberechnung & Recurrence erfolgreich!');
	} else {
		console.log('ℹ KI nicht aktiviert, Gemini-Parsing übersprungen.');
	}

	// Cleanup
	db.prepare('DELETE FROM task_completions WHERE household_id = ?').run(householdId);
	db.prepare('DELETE FROM tasks WHERE household_id = ?').run(householdId);
	db.prepare('DELETE FROM task_categories WHERE household_id = ?').run(householdId);
	db.prepare('DELETE FROM assistant_undo_snapshots WHERE household_id = ?').run(householdId);
	db.prepare('DELETE FROM users WHERE household_id = ?').run(householdId);
	db.prepare('DELETE FROM households WHERE id = ?').run(householdId);

	console.log('=== Alle Strand B Tests erfolgreich bestanden! ===');
}

runTests().catch((err) => {
	console.error('Test fehlgeschlagen:', err);
	process.exit(1);
});
