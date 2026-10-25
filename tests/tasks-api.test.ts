import { db } from '../src/lib/server/db.ts';
import { GET as getTasks, POST as postTask } from '../src/routes/api/tasks/+server.ts';
import { PATCH as patchTask, DELETE as deleteTaskRoute } from '../src/routes/api/tasks/[id]/+server.ts';
import { POST as completeTaskRoute } from '../src/routes/api/tasks/[id]/complete/+server.ts';
import { POST as undoTaskRoute } from '../src/routes/api/tasks/[id]/undo/+server.ts';
import {
	GET as getCategories,
	POST as postCategory,
	PATCH as patchCategory,
	DELETE as deleteCategoryRoute
} from '../src/routes/api/tasks/categories/+server.ts';
import { randomUUID } from 'node:crypto';

function assert(condition: unknown, msg: string): asserts condition {
	if (!condition) throw new Error(`Assertion failed: ${msg}`);
}

async function runApiTests() {
	console.log('🚀 Starte Tests für REST API Endpunkte...');

	const testHouseholdId = 'test-hh-api-' + randomUUID().slice(0, 8);
	const testUserId = 'test-user-api-' + randomUUID().slice(0, 8);

	db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(
		testHouseholdId,
		'API Test Haushalt',
		Date.now()
	);
	db.prepare(
		'INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	).run(testUserId, testHouseholdId, 'API User', 'api_' + Date.now(), 'hash', Date.now());

	const locals = {
		user: {
			id: testUserId,
			householdId: testHouseholdId,
			name: 'API User',
			username: 'apiuser'
		}
	} as any;

	try {
		// 1. GET /api/tasks/categories (initialisiert Default Categories)
		const catRes = await getCategories({ locals } as any);
		const catData = await catRes.json();
		assert(catData.categories.length === 5, 'GET /api/tasks/categories sollte 5 Defaults liefern');
		const defaultCatId = catData.categories[0].id;

		// 2. POST /api/tasks/categories
		const newCatReq = new Request('http://localhost/api/tasks/categories', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ name: 'Hobby', icon: 'palette' })
		});
		const postCatRes = await postCategory({ request: newCatReq, locals } as any);
		assert(postCatRes.status === 201, 'POST category should return 201');
		const postCatData = await postCatRes.json();
		const hobbyCatId = postCatData.category.id;
		assert(hobbyCatId && postCatData.category.name === 'Hobby', 'Kategorieerstellung fehlgeschlagen');

		// 3. PATCH /api/tasks/categories
		const patchCatReq = new Request('http://localhost/api/tasks/categories', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ id: hobbyCatId, name: 'Freizeit & Hobby', icon: 'smile' })
		});
		const patchCatRes = await patchCategory({ request: patchCatReq, locals } as any);
		const patchCatData = await patchCatRes.json();
		assert(patchCatData.category.name === 'Freizeit & Hobby', 'PATCH category fehlgeschlagen');

		// 4. POST /api/tasks (Aufgabe erstellen)
		const postTaskReq = new Request('http://localhost/api/tasks', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				categoryId: hobbyCatId,
				title: 'Gitarrensaiten wechseln',
				dueDate: '2026-11-01',
				recurrenceType: 'sliding',
				recurrenceInterval: 1,
				recurrenceUnit: 'months'
			})
		});
		const postTaskRes = await postTask({ request: postTaskReq, locals } as any);
		assert(postTaskRes.status === 201, 'POST task should return 201');
		const postTaskData = await postTaskRes.json();
		const taskId = postTaskData.task.id;
		assert(taskId && postTaskData.task.title === 'Gitarrensaiten wechseln', 'Task-Erstellung fehlgeschlagen');

		// 5. GET /api/tasks (Aufgaben auflisten)
		const listTasksReq = {
			locals,
			url: new URL('http://localhost/api/tasks')
		} as any;
		const listTasksRes = await getTasks(listTasksReq);
		const listData = await listTasksRes.json();
		assert(listData.tasks.length === 1, 'GET /api/tasks sollte 1 Task zurückgeben');
		assert(listData.tasks[0].id === taskId, 'Task ID mismatch');
		assert(listData.categories.length === 6, 'Kategorien sollten mitgeliefert werden');

		// 6. PATCH /api/tasks/[id]
		const patchTaskReq = new Request(`http://localhost/api/tasks/${taskId}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ notes: 'Elixir 10-46 verwenden' })
		});
		const patchTaskRes = await patchTask({ params: { id: taskId }, request: patchTaskReq, locals } as any);
		const patchTaskData = await patchTaskRes.json();
		assert(patchTaskData.task.notes === 'Elixir 10-46 verwenden', 'PATCH task fehlgeschlagen');

		// 7. POST /api/tasks/[id]/complete
		const completeRes = await completeTaskRoute({ params: { id: taskId }, locals } as any);
		const completeData = await completeRes.json();
		assert(completeData.ok === true, 'POST complete fehlgeschlagen');
		assert(completeData.task.dueDate !== '2026-11-01', 'Complete sollte Fälligkeit weiterschalten');

		// 8. POST /api/tasks/[id]/undo
		const undoRes = await undoTaskRoute({ params: { id: taskId }, locals } as any);
		const undoData = await undoRes.json();
		assert(undoData.ok === true, 'POST undo fehlgeschlagen');
		assert(undoData.task.dueDate === '2026-11-01', 'Undo sollte ursprüngliche Fälligkeit wiederherstellen');

		// 9. DELETE /api/tasks/categories (mit Verschieben in defaultCatId)
		const deleteCatReq = new Request(`http://localhost/api/tasks/categories?id=${hobbyCatId}&targetCategoryId=${defaultCatId}`, {
			method: 'DELETE'
		});
		const deleteCatRes = await deleteCategoryRoute({
			request: deleteCatReq,
			locals,
			url: new URL(deleteCatReq.url)
		} as any);
		const deleteCatData = await deleteCatRes.json();
		assert(deleteCatData.ok === true, 'DELETE category fehlgeschlagen');

		// Task sollte jetzt in defaultCatId sein
		const checkTaskRes = await getTasks(listTasksReq);
		const checkData = await checkTaskRes.json();
		assert(checkData.tasks[0].categoryId === defaultCatId, 'Task wurde nicht in defaultCatId verschoben');

		// 10. DELETE /api/tasks/[id]
		const deleteTaskRes = await deleteTaskRoute({ params: { id: taskId }, locals } as any);
		const deleteTaskData = await deleteTaskRes.json();
		assert(deleteTaskData.ok === true, 'DELETE task fehlgeschlagen');

		const afterDeleteList = await (await getTasks(listTasksReq)).json();
		assert(afterDeleteList.tasks.length === 0, 'Gelöschter Task sollte nicht mehr gelistet werden');

		console.log('✅ Alle REST API Endpunkte erfolgreich getestet!');
	} finally {
		db.prepare('DELETE FROM task_completions WHERE household_id = ?').run(testHouseholdId);
		db.prepare('DELETE FROM tasks WHERE household_id = ?').run(testHouseholdId);
		db.prepare('DELETE FROM task_categories WHERE household_id = ?').run(testHouseholdId);
		db.prepare('DELETE FROM users WHERE household_id = ?').run(testHouseholdId);
		db.prepare('DELETE FROM households WHERE id = ?').run(testHouseholdId);
	}
}

runApiTests().catch((err) => {
	console.error('❌ API Test fehlgeschlagen:', err);
	process.exit(1);
});
