import assert from 'node:assert';
import { POST } from '../src/routes/api/tasks/parse/+server.ts';

async function testEndpoint() {
	console.log('Testing POST /api/tasks/parse endpoint...');
	const req = new Request('http://localhost/api/tasks/parse', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			text: 'Morgen Reifen wechseln bei Patrick'
		})
	});

	const response = await POST({
		request: req,
		locals: { user: { id: 'u1', householdId: 'h1', name: 'Patrick', username: 'patrick' } }
	} as any);

	assert.strictEqual(response.status, 200, 'Should return 200');
	const json = await response.json();
	console.log('Response from /api/tasks/parse:', json);
	assert.ok(json.task, 'Response has task');
	assert.ok(json.task.title.length > 0, 'Task has title');
	assert.ok(json.task.dueDate, 'Task has calculated dueDate');
	console.log('✓ POST /api/tasks/parse erfolgreich getestet!');
}

testEndpoint().catch((e) => {
	console.error('Endpoint Test fehlgeschlagen:', e);
	process.exit(1);
});
