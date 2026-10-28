import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { aiEnabled } from '#lib/server/ai.ts';
import {
	processAssistantInput,
	executeShoppingAddDirect,
	executeRecipeSaveDirect,
	executeTaskCreateDirect,
	executeTaskCompleteDirect,
	executeTaskDeleteDirect,
	executeTaskListDirect,
	undoLastAction
} from '#lib/server/assistant-actions.ts';

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user;
	if (!user) {
		error(401, 'Nicht autorisiert');
	}

	const contentType = request.headers.get('content-type') || '';

	try {
		// 1. JSON Request
		if (contentType.includes('application/json')) {
			const body = await request.json().catch(() => null);
			if (!body) {
				error(400, 'Ungültiger JSON-Body');
			}

			// Direkte Aktionen
			if (body.action === 'undo') {
				const undoRes = undoLastAction(user.householdId, body.undoId);
				return json(undoRes, { status: undoRes.ok ? 200 : 400 });
			}

			if (body.action === 'shopping_add' && Array.isArray(body.items)) {
				const addRes = executeShoppingAddDirect(user.householdId, user.id, body.items);
				return json(addRes);
			}

			if (body.action === 'recipe_save' && body.recipe) {
				const saveRes = executeRecipeSaveDirect(user.householdId, user.id, body.recipe);
				return json(saveRes);
			}

			if ((body.action === 'task_create' || body.action === 'create_task') && (Array.isArray(body.tasks) || body.task)) {
				const tasks = Array.isArray(body.tasks) ? body.tasks : [body.task];
				const taskRes = executeTaskCreateDirect(user.householdId, user.id, tasks);
				return json(taskRes);
			}

			if ((body.action === 'task_complete' || body.action === 'complete_task') && (Array.isArray(body.tasks) || body.task || body.id)) {
				const tasks = Array.isArray(body.tasks) ? body.tasks : [body.task || { id: body.id, title: body.title }];
				const completeRes = executeTaskCompleteDirect(user.householdId, user.id, tasks);
				return json(completeRes);
			}

			if ((body.action === 'task_delete' || body.action === 'delete_task') && (Array.isArray(body.tasks) || body.task || body.id)) {
				const tasks = Array.isArray(body.tasks) ? body.tasks : [body.task || { id: body.id, title: body.title }];
				const delRes = executeTaskDeleteDirect(user.householdId, user.id, tasks);
				return json(delRes);
			}

			if (body.action === 'task_list' || body.action === 'list_tasks') {
				const tasks = executeTaskListDirect(user.householdId, body.options);
				return json({ ok: true, tasks });
			}

			// KI-Nachricht verarbeiten
			const message = body.message || body.text;
			if (typeof message !== 'string' || !message.trim()) {
				error(400, 'Nachricht oder Aktion erforderlich');
			}

			if (!aiEnabled()) {
				error(503, 'KI ist derzeit nicht konfiguriert');
			}

			const history = Array.isArray(body.history) ? body.history : undefined;

			const result = await processAssistantInput(user.householdId, user.id, {
				text: message.trim().slice(0, 3000),
				history
			});
			return json(result);
		}

		// 2. Multipart FormData (Audio Upload aus AssistantStore)
		if (contentType.includes('multipart/form-data')) {
			if (!aiEnabled()) {
				error(503, 'KI ist derzeit nicht konfiguriert');
			}

			const formData = await request.formData().catch(() => null);
			if (!formData) {
				error(400, 'Ungültige Formulardaten');
			}

			const file = formData.get('audio');
			if (!file || !(file instanceof Blob)) {
				error(400, 'Keine Audiodatei gefunden');
			}

			const buf = Buffer.from(await file.arrayBuffer());
			if (buf.length === 0) {
				error(400, 'Audiodatei ist leer');
			}
			if (buf.length > MAX_AUDIO_BYTES) {
				error(413, 'Audioaufnahme ist zu groß');
			}

			let history: any[] | undefined = undefined;
			const rawHistory = formData.get('history');
			if (typeof rawHistory === 'string' && rawHistory.trim()) {
				try {
					const parsed = JSON.parse(rawHistory);
					if (Array.isArray(parsed)) history = parsed;
				} catch {
					// ignore invalid history JSON
				}
			}

			const mimeType = file.type || 'audio/webm';
			const result = await processAssistantInput(user.householdId, user.id, {
				audio: buf,
				mimeType,
				history
			});
			return json(result);
		}

		// 3. Direkter Audio-Stream / Buffer
		if (contentType.startsWith('audio/')) {
			if (!aiEnabled()) {
				error(503, 'KI ist derzeit nicht konfiguriert');
			}

			const buf = Buffer.from(await request.arrayBuffer());
			if (buf.length === 0) {
				error(400, 'Audioaufnahme ist leer');
			}
			if (buf.length > MAX_AUDIO_BYTES) {
				error(413, 'Audioaufnahme ist zu groß');
			}

			const mimeType = contentType.split(';')[0] || 'audio/webm';
			const result = await processAssistantInput(user.householdId, user.id, {
				audio: buf,
				mimeType
			});
			return json(result);
		}

		error(415, 'Nicht unterstützter Content-Type');
	} catch (err: any) {
		if (err && typeof err === 'object' && 'status' in err) {
			throw err;
		}
		console.error('Fehler im Assistant-Endpunkt:', err);
		return json({ error: err.message || 'Verarbeitung fehlgeschlagen' }, { status: 500 });
	}
};
