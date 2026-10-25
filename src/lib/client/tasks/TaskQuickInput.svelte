<script lang="ts">
	import { recorderSupported, Recorder } from '#lib/client/voice.ts';
	import type { Task, TaskCategory } from '#lib/types.ts';

	let {
		categories = [],
		members = [],
		onTaskCreated,
		onShowToast
	}: {
		categories: TaskCategory[];
		members: Array<{ id: string; name: string }>;
		onTaskCreated?: (task: Task) => void;
		onShowToast?: (msg: string) => void;
	} = $props();

	let text = $state('');
	let isRecording = $state(false);
	let isParsing = $state(false);
	let inputEl = $state<HTMLInputElement | null>(null);

	const hasMic = recorderSupported();
	let recorder: Recorder | null = null;

	async function handleSubmit(e?: Event) {
		e?.preventDefault();
		const trimmed = text.trim();
		if (!trimmed || isParsing) return;

		isParsing = true;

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
						onShowToast?.(`„${resData.task.title}“ angelegt`);
						text = '';
					}
				}
			} catch {
				onShowToast?.('Aufgabe konnte nicht angelegt werden');
			}
		} finally {
			isParsing = false;
			inputEl?.focus();
		}
	}

	async function saveParsedTask(parsed: any) {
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
				onShowToast?.(`„${data.task.title}“ angelegt`);
			}
		} else {
			onShowToast?.('Speichern fehlgeschlagen');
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
		recorder = new Recorder();

		try {
			await recorder.start({
				maxMs: 30_000,
				onAutoStop: () => {
					void stopRecord();
				}
			});
			isRecording = true;
		} catch {
			onShowToast?.('Mikrofonzugriff nicht verfügbar');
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
			onShowToast?.(err instanceof Error ? err.message : 'Sprachaufnahme fehlgeschlagen');
		} finally {
			isParsing = false;
			recorder = null;
		}
	}
</script>

<div class="composer">
	<form class="composer-pill" onsubmit={handleSubmit}>
		<input
			bind:this={inputEl}
			bind:value={text}
			placeholder={isParsing ? 'KI analysiert …' : isRecording ? 'Höre zu …' : 'Was ist zu tun? (z. B. Küche wischen morgen)'}
			disabled={isParsing || isRecording}
			enterkeyhint="done"
			autocomplete="off"
			aria-label="Neue Aufgabe eingeben"
		/>

		{#if hasMic}
			<button
				type="button"
				class="composer-icon-btn mic"
				class:recording={isRecording}
				onclick={toggleRecord}
				disabled={isParsing}
				title={isRecording ? 'Aufnahme stoppen' : 'Aufgabe sprechen'}
				aria-label={isRecording ? 'Aufnahme stoppen' : 'Aufgabe sprechen'}
			>
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
					<path d="M19 10v2a7 7 0 0 1-14 0v-2" />
					<line x1="12" y1="19" x2="12" y2="23" />
					<line x1="8" y1="23" x2="16" y2="23" />
				</svg>
			</button>
		{/if}

		<button
			type="submit"
			class="composer-icon-btn add"
			disabled={isParsing || (!text.trim() && !isRecording)}
			title="Aufgabe anlegen"
			aria-label="Aufgabe anlegen"
		>
			<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
				<line x1="12" y1="5" x2="12" y2="19" />
				<line x1="5" y1="12" x2="19" y2="12" />
			</svg>
		</button>
	</form>
</div>
