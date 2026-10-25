<script lang="ts">
	import { recorderSupported, Recorder } from '#lib/client/voice.ts';
	import type { Task, TaskCategory } from '#lib/types.ts';

	let {
		categories = [],
		members = [],
		onTaskCreated,
		onOpenModal
	}: {
		categories: TaskCategory[];
		members: Array<{ id: string; name: string }>;
		onTaskCreated?: (task: Task) => void;
		onOpenModal?: () => void;
	} = $props();

	let text = $state('');
	let isRecording = $state(false);
	let isParsing = $state(false);
	let errorMessage = $state<string | null>(null);

	const hasMic = recorderSupported();
	let recorder: Recorder | null = null;

	async function handleSubmit(e?: Event) {
		e?.preventDefault();
		const trimmed = text.trim();
		if (!trimmed || isParsing) return;

		isParsing = true;
		errorMessage = null;

		try {
			const res = await fetch('/api/tasks/parse', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ text: trimmed })
			});

			if (!res.ok) {
				throw new Error('Fehler beim Analysieren');
			}

			const data = await res.json();
			const parsed = data.task;

			if (parsed && parsed.title) {
				await saveParsedTask(parsed);
				text = '';
			} else {
				throw new Error('Konnte keine Aufgabe erkennen');
			}
		} catch (err) {
			// Fallback: Erstelle einfache Aufgabe mit dem Text direkt
			try {
				const fallbackCategory = categories[0]?.id || '';
				const fallbackRes = await fetch('/api/tasks', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({
						title: trimmed,
						categoryId: fallbackCategory,
						recurrenceType: 'once'
					})
				});
				if (fallbackRes.ok) {
					const resData = await fallbackRes.json();
					if (resData.task) {
						onTaskCreated?.(resData.task);
						text = '';
					}
				}
			} catch {
				errorMessage = err instanceof Error ? err.message : 'Fehler beim Anlegen';
			}
		} finally {
			isParsing = false;
		}
	}

	async function saveParsedTask(parsed: any) {
		// Ermittle categoryId aus categoryHint oder Fallback
		let categoryId = categories[0]?.id;
		if (parsed.categoryHint) {
			const hintLower = parsed.categoryHint.toLowerCase();
			const matched = categories.find(
				(c) =>
					c.name.toLowerCase() === hintLower ||
					c.name.toLowerCase().includes(hintLower) ||
					hintLower.includes(c.name.toLowerCase())
			);
			if (matched) {
				categoryId = matched.id;
			}
		}

		// Ermittle assignedTo aus assignedToName
		let assignedTo: string | null = null;
		if (parsed.assignedToName) {
			const nameLower = parsed.assignedToName.toLowerCase();
			const matchedUser = members.find(
				(m) =>
					m.name.toLowerCase() === nameLower ||
					m.name.toLowerCase().includes(nameLower) ||
					nameLower.includes(m.name.toLowerCase())
			);
			if (matchedUser) {
				assignedTo = matchedUser.id;
			}
		}

		const recurrence = parsed.recurrence || {};
		const payload = {
			title: parsed.title,
			categoryId,
			assignedTo,
			dueDate: parsed.dueDate || null,
			recurrenceType: recurrence.type || 'once',
			recurrenceInterval: recurrence.interval || null,
			recurrenceUnit: recurrence.unit || null,
			seasonalMonth: recurrence.month || null,
			seasonalDay: recurrence.day || null,
			notes: parsed.notes || ''
		};

		const res = await fetch('/api/tasks', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(payload)
		});

		if (res.ok) {
			const data = await res.json();
			if (data.task) {
				onTaskCreated?.(data.task);
			}
		}
	}

	async function toggleRecord() {
		if (isRecording) {
			stopRecord();
		} else {
			await startRecord();
		}
	}

	async function startRecord() {
		if (!hasMic || isParsing) return;
		errorMessage = null;
		recorder = new Recorder();

		try {
			await recorder.start({
				maxMs: 30_000,
				onAutoStop: () => {
					void stopRecord();
				}
			});
			isRecording = true;
		} catch (err) {
			errorMessage = 'Mikrofonzugriff verweigert oder nicht verfügbar';
			isRecording = false;
		}
	}

	async function stopRecord() {
		if (!recorder || !isRecording) return;
		isRecording = false;
		isParsing = true;

		try {
			const blob = await recorder.stop();
			if (!blob || blob.size === 0) {
				isParsing = false;
				return;
			}

			const formData = new FormData();
			formData.append('audio', blob, 'recording.webm');

			const res = await fetch('/api/tasks/parse', {
				method: 'POST',
				body: formData
			});

			if (!res.ok) {
				throw new Error('Audio konnte nicht analysiert werden');
			}

			const data = await res.json();
			if (data.task && data.task.title) {
				await saveParsedTask(data.task);
			} else {
				throw new Error('Keine Aufgabe in der Aufnahme erkannt');
			}
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : 'Sprachanalyse fehlgeschlagen';
		} finally {
			isParsing = false;
			recorder = null;
		}
	}
</script>

<div class="quick-input-card">
	<form class="input-form" onsubmit={handleSubmit}>
		<div class="input-wrapper">
			<input
				type="text"
				bind:value={text}
				placeholder={isParsing ? 'KI analysiert Aufgabe…' : 'Aufgabe eingeben oder per Sprache erfassen…'}
				disabled={isParsing || isRecording}
				class="task-input"
				aria-label="Neue Aufgabe eingeben"
			/>

			{#if hasMic}
				<button
					type="button"
					class="mic-btn"
					class:recording={isRecording}
					onclick={toggleRecord}
					disabled={isParsing}
					title={isRecording ? 'Aufnahme stoppen' : 'Aufgabe sprechen'}
					aria-label={isRecording ? 'Aufnahme stoppen' : 'Aufgabe sprechen'}
				>
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
						<path d="M19 10v2a7 7 0 0 1-14 0v-2" />
						<line x1="12" y1="19" x2="12" y2="23" />
						<line x1="8" y1="23" x2="16" y2="23" />
					</svg>
					{#if isRecording}
						<span class="pulse-ring"></span>
					{/if}
				</button>
			{/if}

			{#if text.trim().length > 0}
				<button
					type="submit"
					class="submit-btn"
					disabled={isParsing}
					title="Aufgabe anlegen"
					aria-label="Aufgabe anlegen"
				>
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
						<line x1="12" y1="5" x2="12" y2="19" />
						<line x1="5" y1="12" x2="19" y2="12" />
					</svg>
				</button>
			{/if}
		</div>

		{#if onOpenModal}
			<button
				type="button"
				class="manual-btn"
				onclick={onOpenModal}
				title="Detailliert anlegen mit Modal"
			>
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
					<line x1="12" y1="5" x2="12" y2="19" />
					<line x1="5" y1="12" x2="19" y2="12" />
				</svg>
				<span>Mehr Details</span>
			</button>
		{/if}
	</form>

	{#if errorMessage}
		<p class="error-text" role="alert">{errorMessage}</p>
	{/if}
</div>

<style>
	.quick-input-card {
		background: var(--color-surface, #ffffff);
		border: 1px solid var(--color-border, #e2e8f0);
		border-radius: 14px;
		padding: 10px 14px;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
	}

	.input-form {
		display: flex;
		gap: 8px;
		align-items: center;
	}

	.input-wrapper {
		position: relative;
		display: flex;
		align-items: center;
		flex: 1;
		background: var(--color-bg, #f8fafc);
		border: 1.5px solid var(--color-border, #e2e8f0);
		border-radius: 10px;
		padding: 4px 8px;
		transition: border-color 0.15s ease;
	}

	.input-wrapper:focus-within {
		border-color: var(--color-primary, #3b82f6);
		background: var(--color-surface, #ffffff);
	}

	.task-input {
		flex: 1;
		border: none;
		outline: none;
		background: transparent;
		font-size: 0.95rem;
		color: var(--color-text, #1e293b);
		padding: 6px 4px;
		min-width: 0;
	}

	.mic-btn, .submit-btn {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 8px;
		border: none;
		background: transparent;
		color: var(--color-text-muted, #64748b);
		cursor: pointer;
		flex-shrink: 0;
		transition: all 0.15s ease;
	}

	.mic-btn svg, .submit-btn svg {
		width: 19px;
		height: 19px;
	}

	.mic-btn:hover {
		background: rgba(0, 0, 0, 0.05);
		color: var(--color-text, #1e293b);
	}

	.mic-btn.recording {
		background: #fee2e2;
		color: #ef4444;
	}

	.pulse-ring {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		border-radius: 8px;
		border: 2px solid #ef4444;
		animation: pulse 1.5s infinite;
	}

	@keyframes pulse {
		0% { transform: scale(1); opacity: 1; }
		50% { transform: scale(1.15); opacity: 0.4; }
		100% { transform: scale(1); opacity: 1; }
	}

	.submit-btn {
		background: var(--color-primary, #3b82f6);
		color: #ffffff;
	}

	.submit-btn:hover {
		opacity: 0.9;
	}

	.manual-btn {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 8px 12px;
		border-radius: 10px;
		border: 1px solid var(--color-border, #e2e8f0);
		background: var(--color-surface, #ffffff);
		color: var(--color-text-muted, #64748b);
		font-size: 0.85rem;
		font-weight: 500;
		cursor: pointer;
		white-space: nowrap;
		flex-shrink: 0;
		transition: all 0.15s ease;
	}

	.manual-btn:hover {
		color: var(--color-text, #1e293b);
		background: var(--color-bg, #f8fafc);
	}

	.error-text {
		margin: 6px 0 0 4px;
		font-size: 0.8rem;
		color: #ef4444;
	}

	@media (max-width: 480px) {
		.manual-btn span {
			display: none;
		}
		.manual-btn {
			padding: 8px;
		}
	}
</style>
