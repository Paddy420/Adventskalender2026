<script lang="ts">
	import type { Task, TaskCategory, TaskRecurrenceType, TaskRecurrenceUnit } from '#lib/types.ts';
	import TaskIcon from './TaskIcon.svelte';
	import { getTodayDateStr } from './taskUtils.ts';
	import { sheetDismiss } from '../gestures/index.ts';

	let {
		open = false,
		task = null,
		categories = [],
		members = [],
		defaultCategoryId,
		onclose,
		onsave,
		ondelete
	}: {
		open: boolean;
		task: Task | null;
		categories: TaskCategory[];
		members: Array<{ id: string; name: string }>;
		defaultCategoryId?: string;
		onclose: () => void;
		onsave: (data: {
			id?: string;
			title: string;
			categoryId: string;
			assignedTo: string | null;
			dueDate: string | null;
			recurrenceType: TaskRecurrenceType;
			recurrenceInterval: number | null;
			recurrenceUnit: TaskRecurrenceUnit | null;
			seasonalMonth: number | null;
			seasonalDay: number | null;
			notes: string;
		}) => void | Promise<void>;
		ondelete?: (taskId: string) => void | Promise<void>;
	} = $props();

	let title = $state('');
	let categoryId = $state('');
	let assignedTo = $state<string>('');
	let dueDate = $state<string>('');
	let recurrenceType = $state<TaskRecurrenceType>('once');
	let recurrenceInterval = $state<number>(1);
	let recurrenceUnit = $state<TaskRecurrenceUnit>('weeks');
	let seasonalMonth = $state<number>(new Date().getMonth() + 1);
	let seasonalDay = $state<number | null>(1);
	let notes = $state('');

	let saving = $state(false);
	let deleting = $state(false);
	let showDeleteConfirm = $state(false);
	let errorMessage = $state<string | null>(null);

	const MONTHS = [
		{ value: 1, label: 'Januar' },
		{ value: 2, label: 'Februar' },
		{ value: 3, label: 'März' },
		{ value: 4, label: 'April' },
		{ value: 5, label: 'Mai' },
		{ value: 6, label: 'Juni' },
		{ value: 7, label: 'Juli' },
		{ value: 8, label: 'August' },
		{ value: 9, label: 'September' },
		{ value: 10, label: 'Oktober' },
		{ value: 11, label: 'November' },
		{ value: 12, label: 'Dezember' }
	];

	$effect(() => {
		if (open) {
			errorMessage = null;
			showDeleteConfirm = false;
			saving = false;
			deleting = false;

			if (task) {
				title = task.title;
				categoryId = task.categoryId || categories[0]?.id || '';
				assignedTo = task.assignedTo || '';
				dueDate = task.dueDate || '';
				recurrenceType = task.recurrenceType || 'once';
				recurrenceInterval = task.recurrenceInterval ?? 1;
				recurrenceUnit = task.recurrenceUnit ?? 'weeks';
				seasonalMonth = task.seasonalMonth ?? (new Date().getMonth() + 1);
				seasonalDay = task.seasonalDay ?? (task.dueDate ? new Date(task.dueDate + 'T00:00:00').getDate() : 1);
				notes = task.notes || '';
			} else {
				title = '';
				categoryId = defaultCategoryId || categories[0]?.id || '';
				assignedTo = '';
				dueDate = getTodayDateStr();
				recurrenceType = 'once';
				recurrenceInterval = 1;
				recurrenceUnit = 'weeks';
				seasonalMonth = new Date().getMonth() + 1;
				seasonalDay = 1;
				notes = '';
			}
		}
	});

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			onclose();
		}
	}

	function setQuickDate(type: 'today' | 'tomorrow' | 'nextWeek' | 'clear') {
		if (type === 'clear') {
			dueDate = '';
			return;
		}

		const d = new Date();
		if (type === 'tomorrow') {
			d.setDate(d.getDate() + 1);
		} else if (type === 'nextWeek') {
			d.setDate(d.getDate() + 7);
		}

		const y = d.getFullYear();
		const m = String(d.getMonth() + 1).padStart(2, '0');
		const day = String(d.getDate()).padStart(2, '0');
		dueDate = `${y}-${m}-${day}`;
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		const trimmedTitle = title.trim();
		if (!trimmedTitle) {
			errorMessage = 'Bitte gib einen Aufgabentitel ein.';
			return;
		}

		errorMessage = null;
		saving = true;

		try {
			await onsave({
				id: task?.id,
				title: trimmedTitle,
				categoryId: categoryId || categories[0]?.id || '',
				assignedTo: assignedTo || null,
				dueDate: dueDate || null,
				recurrenceType,
				recurrenceInterval:
					recurrenceType === 'sliding' || recurrenceType === 'fixed'
						? Number(recurrenceInterval) || 1
						: null,
				recurrenceUnit:
					recurrenceType === 'sliding' || recurrenceType === 'fixed'
						? recurrenceUnit
						: null,
				seasonalMonth: recurrenceType === 'seasonal' ? Number(seasonalMonth) : null,
				seasonalDay:
					recurrenceType === 'seasonal' || recurrenceType === 'fixed'
						? seasonalDay
							? Number(seasonalDay)
							: null
						: null,
				notes: notes.trim()
			});
			onclose();
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : 'Fehler beim Speichern';
		} finally {
			saving = false;
		}
	}

	async function handleDelete() {
		if (!task || !ondelete) return;
		deleting = true;
		errorMessage = null;
		try {
			await ondelete(task.id);
			onclose();
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : 'Fehler beim Löschen';
		} finally {
			deleting = false;
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div class="sheet-backdrop" role="presentation" onclick={onclose}></div>

	<div
		class="sheet stack"
		use:sheetDismiss={{ ondismiss: onclose }}
		role="dialog"
		aria-modal="true"
		aria-labelledby="task-sheet-title"
	>
		<div class="sheet-handle"></div>

		<div class="sheet-header">
			<h2 id="task-sheet-title">
				{task ? 'Aufgabe anpassen' : 'Neue Aufgabe'}
			</h2>
			{#if task && ondelete && !showDeleteConfirm}
				<button type="button" class="danger-link" onclick={() => (showDeleteConfirm = true)}>
					Löschen
				</button>
			{/if}
		</div>

		{#if errorMessage}
			<p class="error">{errorMessage}</p>
		{/if}

		{#if showDeleteConfirm && task}
			<div class="delete-confirmation-box stack">
				<p class="small">
					Möchtest du die Aufgabe <strong>„{task.title}“</strong> wirklich löschen?
				</p>
				<div class="row">
					<button
						type="button"
						onclick={() => (showDeleteConfirm = false)}
						disabled={deleting}
					>
						Abbrechen
					</button>
					<button
						type="button"
						class="danger"
						onclick={handleDelete}
						disabled={deleting}
					>
						{deleting ? 'Löschen …' : 'Endgültig löschen'}
					</button>
				</div>
			</div>
		{:else}
			<form onsubmit={handleSubmit} class="stack">
				<label>
					Titel
					<input
						type="text"
						bind:value={title}
						placeholder="z. B. Bad putzen, Blumen gießen …"
						required
					/>
				</label>

				<div>
					<label>
						Bereich
						<div class="category-chips cat-chips-wrap">
							{#each categories as cat}
								<button
									type="button"
									class="chip"
									class:active={categoryId === cat.id}
									onclick={() => (categoryId = cat.id)}
								>
									<TaskIcon name={cat.icon} size={14} />
									<span>{cat.name}</span>
								</button>
							{/each}
						</div>
					</label>
				</div>

				<div class="form-row-2">
					<label>
						Zuständigkeit
						<select bind:value={assignedTo}>
							<option value="">👤 Niemand / Offen</option>
							{#each members as member}
								<option value={member.id}>{member.name}</option>
							{/each}
						</select>
					</label>

					<label>
						Fälligkeitsdatum
						<input
							type="date"
							bind:value={dueDate}
						/>
					</label>
				</div>

				<div class="quick-dates-row">
					<button type="button" class="quick-chip" class:selected={dueDate === getTodayDateStr()} onclick={() => setQuickDate('today')}>
						Heute
					</button>
					<button type="button" class="quick-chip" onclick={() => setQuickDate('tomorrow')}>
						Morgen
					</button>
					<button type="button" class="quick-chip" onclick={() => setQuickDate('nextWeek')}>
						+7 Tage
					</button>
					{#if dueDate}
						<button type="button" class="quick-chip clear" onclick={() => setQuickDate('clear')}>
							✕ Ohne Datum
						</button>
					{/if}
				</div>

				<div class="recurrence-card">
					<span class="recurrence-title">Wiederholung</span>
					<div class="segmented-control">
						<button
							type="button"
							class="segment-btn"
							class:active={recurrenceType === 'once'}
							onclick={() => (recurrenceType = 'once')}
						>
							Einmalig
						</button>
						<button
							type="button"
							class="segment-btn"
							class:active={recurrenceType === 'sliding'}
							onclick={() => (recurrenceType = 'sliding')}
						>
							Gleitend
						</button>
						<button
							type="button"
							class="segment-btn"
							class:active={recurrenceType === 'fixed'}
							onclick={() => (recurrenceType = 'fixed')}
						>
							Fester Tag
						</button>
						<button
							type="button"
							class="segment-btn"
							class:active={recurrenceType === 'seasonal'}
							onclick={() => (recurrenceType = 'seasonal')}
						>
							Saisonal
						</button>
					</div>

					{#if recurrenceType === 'sliding' || recurrenceType === 'fixed'}
						<div class="interval-row">
							<span class="small muted">Alle</span>
							<input
								type="number"
								min="1"
								max="365"
								bind:value={recurrenceInterval}
								class="number-input"
							/>
							<select bind:value={recurrenceUnit} class="unit-select">
								<option value="days">Tage</option>
								<option value="weeks">Wochen</option>
								<option value="months">Monate</option>
							</select>
						</div>
						<p class="small muted helper-text">
							{#if recurrenceType === 'sliding'}
								Wird ab dem Tag des Erledigens neu berechnet (z. B. Bettwäsche waschen).
							{:else}
								Fester Rhythmus (z. B. Müllabfuhr jeden zweiten Dienstag).
							{/if}
						</p>
					{:else if recurrenceType === 'seasonal'}
						<div class="interval-row">
							<span class="small muted">Jährlich im</span>
							<select bind:value={seasonalMonth} class="month-select">
								{#each MONTHS as m}
									<option value={m.value}>{m.label}</option>
								{/each}
							</select>
							<span class="small muted">am Tag</span>
							<input
								type="number"
								min="1"
								max="31"
								bind:value={seasonalDay}
								class="number-input small"
							/>
						</div>
						<p class="small muted helper-text">
							Für jährliche Aufgaben (z. B. Winterreifen wechseln im Oktober).
						</p>
					{/if}
				</div>

				<label>
					Notizen (optional)
					<textarea
						bind:value={notes}
						rows="2"
						placeholder="Details, Checkliste oder Hinweise …"
					></textarea>
				</label>

				<div class="row">
					<button type="button" onclick={onclose}>Abbrechen</button>
					<button type="submit" class="primary" disabled={saving || !title.trim()}>
						{saving ? 'Speichern …' : task ? 'Speichern' : 'Aufgabe anlegen'}
					</button>
				</div>
			</form>
		{/if}
	</div>
{/if}

<style>
	.cat-chips-wrap {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin-top: 0.3rem;
	}

	.quick-dates-row {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		overflow-x: auto;
		margin-top: -0.3rem;
	}

	.quick-chip {
		padding: 0.28rem 0.6rem;
		border-radius: 999px;
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		font-size: 0.78rem;
		font-weight: 550;
		color: var(--text);
		cursor: pointer;
		white-space: nowrap;
		transition: all 0.15s;
	}

	.quick-chip:hover {
		border-color: var(--accent);
	}

	.quick-chip.selected {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}

	.quick-chip.clear {
		color: var(--muted);
	}

	.recurrence-card {
		background: var(--surface-subtle);
		padding: 0.75rem;
		border-radius: var(--radius-sm);
		border: 1px solid var(--line);
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.recurrence-title {
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--muted);
	}

	.segmented-control {
		display: flex;
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: 9px;
		padding: 2px;
		gap: 2px;
	}

	.segment-btn {
		flex: 1;
		border: none;
		background: transparent;
		padding: 0.35rem 0.2rem;
		font-size: 0.78rem;
		font-weight: 500;
		border-radius: 7px;
		color: var(--muted);
		cursor: pointer;
		transition: all 0.15s;
		text-align: center;
	}

	.segment-btn.active {
		background: var(--accent);
		color: #ffffff;
		font-weight: 600;
	}

	.interval-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		margin-top: 0.2rem;
	}

	.number-input {
		width: 65px;
		padding: 0.45rem 0.5rem;
	}

	.number-input.small {
		width: 55px;
	}

	.unit-select,
	.month-select {
		flex: 1;
		padding: 0.45rem 0.5rem;
	}

	.helper-text {
		margin: 0;
		font-size: 0.76rem;
		line-height: 1.35;
	}

	.delete-confirmation-box {
		padding: 0.25rem 0;
	}
</style>