<script lang="ts">
	import type { Task, TaskCategory, TaskRecurrenceType, TaskRecurrenceUnit } from '#lib/types.ts';
	import TaskIcon from './TaskIcon.svelte';
	import { getTodayDateStr } from './taskUtils.ts';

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

	// Synchronisiere Formular bei Öffnen / Wechsel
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
			errorMessage = 'Bitte gib einen Titel für die Aufgabe ein.';
			return;
		}
		if (!categoryId) {
			errorMessage = 'Bitte wähle einen Bereich aus.';
			return;
		}

		errorMessage = null;
		saving = true;
		try {
			await onsave({
				id: task?.id,
				title: trimmedTitle,
				categoryId,
				assignedTo: assignedTo ? assignedTo : null,
				dueDate: dueDate ? dueDate : null,
				recurrenceType,
				recurrenceInterval: recurrenceType === 'once' ? null : Number(recurrenceInterval) || 1,
				recurrenceUnit: recurrenceType === 'sliding' ? recurrenceUnit : null,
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
		class="sheet task-sheet"
		role="dialog"
		aria-modal="true"
		aria-labelledby="task-sheet-title"
	>
		<div class="sheet-handle"></div>
		<header class="sheet-header">
			<h2 id="task-sheet-title">
				{task ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'}
			</h2>
			<button type="button" class="close-btn" onclick={onclose} aria-label="Schließen">✕</button>
		</header>

		{#if errorMessage}
			<div class="error-banner" role="alert">{errorMessage}</div>
		{/if}

		{#if showDeleteConfirm && task}
			<div class="delete-confirmation-box">
				<h3>Aufgabe löschen?</h3>
				<p class="delete-hint">
					Möchtest du die Aufgabe <strong>„{task.title}“</strong> wirklich löschen?
				</p>
				<div class="confirm-actions">
					<button
						type="button"
						class="cancel-btn"
						onclick={() => (showDeleteConfirm = false)}
						disabled={deleting}
					>
						Abbrechen
					</button>
					<button
						type="button"
						class="danger-btn"
						onclick={handleDelete}
						disabled={deleting}
					>
						{deleting ? 'Löschen...' : 'Endgültig löschen'}
					</button>
				</div>
			</div>
		{:else}
			<form onsubmit={handleSubmit} class="task-form">
				<!-- 1. Titel -->
				<label class="field-label">
					<span>Aufgabentitel</span>
					<!-- svelte-ignore a11y_autofocus -->
					<input
						type="text"
						bind:value={title}
						placeholder="z. B. Filter der Kaffeemaschine reinigen"
						required
						autofocus
					/>
				</label>

				<!-- 2. Bereich -->
				<div class="field-section">
					<span class="field-label-text">Bereich</span>
					{#if categories.length > 0}
						<div class="category-chips" role="radiogroup" aria-label="Bereich auswählen">
							{#each categories as cat}
								<button
									type="button"
									role="radio"
									aria-checked={categoryId === cat.id}
									class="cat-chip"
									class:selected={categoryId === cat.id}
									onclick={() => (categoryId = cat.id)}
								>
									<TaskIcon name={cat.icon} size={15} />
									<span>{cat.name}</span>
								</button>
							{/each}
						</div>
					{:else}
						<p class="empty-hint">Keine Bereiche angelegt.</p>
					{/if}
				</div>

				<!-- 3. Zuständigkeit -->
				<label class="field-label">
					<span>Zuständigkeit</span>
					<select bind:value={assignedTo}>
						<option value="">👤 Niemand / Egal wer</option>
						{#each members as member}
							<option value={member.id}>{member.name}</option>
						{/each}
					</select>
				</label>

				<!-- 4. Fälligkeitsdatum & Schnellauswahl -->
				<div class="field-section">
					<span class="field-label-text">Fälligkeitsdatum</span>
					<div class="quick-dates">
						<button
							type="button"
							class="quick-date-btn"
							onclick={() => setQuickDate('today')}
						>
							Heute
						</button>
						<button
							type="button"
							class="quick-date-btn"
							onclick={() => setQuickDate('tomorrow')}
						>
							Morgen
						</button>
						<button
							type="button"
							class="quick-date-btn"
							onclick={() => setQuickDate('nextWeek')}
						>
							Nächste Woche
						</button>
						<button
							type="button"
							class="quick-date-btn clear-btn"
							class:active={!dueDate}
							onclick={() => setQuickDate('clear')}
						>
							Kein Datum
						</button>
					</div>
					<input
						type="date"
						bind:value={dueDate}
						class="date-input"
					/>
				</div>

				<!-- 5. Wiederholung / Rhythmus -->
				<div class="field-section recurrence-box">
					<span class="field-label-text">Wiederholung</span>
					<div class="recurrence-type-chips">
						<button
							type="button"
							class="recurrence-chip"
							class:selected={recurrenceType === 'once'}
							onclick={() => (recurrenceType = 'once')}
						>
							Einmalig
						</button>
						<button
							type="button"
							class="recurrence-chip"
							class:selected={recurrenceType === 'sliding'}
							onclick={() => (recurrenceType = 'sliding')}
						>
							Gleitend
						</button>
						<button
							type="button"
							class="recurrence-chip"
							class:selected={recurrenceType === 'fixed'}
							onclick={() => (recurrenceType = 'fixed')}
						>
							Fester Tag
						</button>
						<button
							type="button"
							class="recurrence-chip"
							class:selected={recurrenceType === 'seasonal'}
							onclick={() => (recurrenceType = 'seasonal')}
						>
							Saisonal
						</button>
					</div>

					<!-- Details je nach Typ -->
					{#if recurrenceType === 'sliding'}
						<div class="recurrence-details">
							<span class="details-label">Wiederholen alle:</span>
							<div class="sliding-inputs">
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
									<option value="years">Jahre</option>
								</select>
							</div>
							<p class="help-text">
								Wird nach Erledigung neu berechnet (z. B. Erledigt am 10. + 2 Wochen = 24.).
							</p>
						</div>
					{:else if recurrenceType === 'fixed'}
						<div class="recurrence-details">
							<span class="details-label">Monatlich an Tag:</span>
							<div class="fixed-inputs">
								<input
									type="number"
									min="1"
									max="31"
									bind:value={seasonalDay}
									placeholder="z. B. 1"
									class="number-input"
								/>
								<span>. des Monats</span>
							</div>
							<p class="help-text">
								Fester Stichtag im Monat (z. B. jeden 1. Miete, Zählerstand etc.).
							</p>
						</div>
					{:else if recurrenceType === 'seasonal'}
						<div class="recurrence-details">
							<span class="details-label">Jährlich im:</span>
							<div class="seasonal-inputs">
								<select bind:value={seasonalMonth} class="month-select">
									{#each MONTHS as m}
										<option value={m.value}>{m.label}</option>
									{/each}
								</select>
								<span>am Tag</span>
								<input
									type="number"
									min="1"
									max="31"
									bind:value={seasonalDay}
									placeholder="1"
									class="number-input small"
								/>
							</div>
							<p class="help-text">
								Für jährliche saisonale Aufgaben (z. B. Winterreifen im Oktober).
							</p>
						</div>
					{/if}
				</div>

				<!-- 6. Notizen -->
				<label class="field-label">
					<span>Notizen & Details</span>
					<textarea
						bind:value={notes}
						rows="3"
						placeholder="Optional: Weitere Hinweise, Links, Checkliste..."
					></textarea>
				</label>

				<!-- Footer -->
				<div class="form-footer">
					{#if task && ondelete}
						<button
							type="button"
							class="text-danger-btn"
							onclick={() => (showDeleteConfirm = true)}
						>
							Aufgabe löschen
						</button>
					{:else}
						<div></div>
					{/if}

					<div class="main-buttons">
						<button type="button" class="cancel-btn" onclick={onclose}>Abbrechen</button>
						<button type="submit" class="submit-btn" disabled={saving || !title.trim()}>
							{saving ? 'Speichern...' : task ? 'Aktualisieren' : 'Aufgabe erstellen'}
						</button>
					</div>
				</div>
			</form>
		{/if}
	</div>
{/if}

<style>
	.task-sheet {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.error-banner {
		background: var(--danger-soft);
		color: var(--danger);
		padding: 0.6rem 0.8rem;
		border-radius: var(--radius-sm);
		font-size: 0.875rem;
		line-height: 1.4;
	}

	.task-form {
		display: flex;
		flex-direction: column;
		gap: 1.05rem;
	}

	.field-label {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-weight: 600;
		font-size: 0.9rem;
	}

	.field-section {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.field-label-text {
		font-weight: 600;
		font-size: 0.9rem;
		color: var(--text);
	}

	.category-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.cat-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.4rem 0.75rem;
		border-radius: 999px;
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		font-size: 0.85rem;
		font-weight: 500;
		color: var(--text);
		cursor: pointer;
		transition: all 0.15s ease;
	}

	.cat-chip.selected {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
		font-weight: 600;
	}

	.quick-dates {
		display: flex;
		gap: 0.35rem;
		flex-wrap: wrap;
	}

	.quick-date-btn {
		padding: 0.32rem 0.65rem;
		border-radius: 8px;
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		font-size: 0.8rem;
		cursor: pointer;
		transition: background 0.15s;
	}

	.quick-date-btn:hover {
		background: var(--line);
	}

	.quick-date-btn.active {
		border-color: var(--accent);
		color: var(--accent);
	}

	.date-input {
		margin-top: 0.25rem;
	}

	.recurrence-box {
		background: var(--surface-subtle);
		padding: 0.75rem;
		border-radius: var(--radius-sm);
		border: 1px solid var(--line);
	}

	.recurrence-type-chips {
		display: flex;
		gap: 0.35rem;
		flex-wrap: wrap;
		margin-top: 0.2rem;
	}

	.recurrence-chip {
		flex: 1 1 auto;
		min-width: 70px;
		padding: 0.4rem 0.5rem;
		font-size: 0.82rem;
		font-weight: 500;
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: 8px;
		cursor: pointer;
		text-align: center;
		transition: all 0.15s ease;
	}

	.recurrence-chip.selected {
		background: var(--accent);
		color: #ffffff;
		border-color: var(--accent);
		font-weight: 600;
	}

	.recurrence-details {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		margin-top: 0.6rem;
		padding-top: 0.6rem;
		border-top: 1px solid var(--line);
	}

	.details-label {
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--muted);
	}

	.sliding-inputs,
	.fixed-inputs,
	.seasonal-inputs {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.number-input {
		width: 75px;
	}

	.number-input.small {
		width: 60px;
	}

	.unit-select,
	.month-select {
		flex: 1;
	}

	.help-text {
		font-size: 0.78rem;
		color: var(--muted);
		margin: 0;
	}

	.empty-hint {
		font-size: 0.85rem;
		color: var(--muted);
		margin: 0;
	}

	.form-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--line);
		margin-top: 0.5rem;
		flex-wrap: wrap;
	}

	.main-buttons {
		display: flex;
		gap: 0.5rem;
		margin-left: auto;
	}

	.cancel-btn {
		padding: 0.6rem 0.95rem;
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		font-weight: 500;
		cursor: pointer;
	}

	.submit-btn {
		padding: 0.6rem 1.15rem;
		background: var(--accent);
		color: #ffffff;
		border: none;
		border-radius: var(--radius-sm);
		font-weight: 600;
		cursor: pointer;
		transition: opacity 0.15s;
	}

	.submit-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.text-danger-btn {
		background: transparent;
		border: none;
		color: var(--danger);
		font-size: 0.875rem;
		cursor: pointer;
		padding: 0.4rem 0.5rem;
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.text-danger-btn:hover {
		opacity: 0.8;
	}

	.danger-btn {
		padding: 0.6rem 1.15rem;
		background: var(--danger);
		color: #ffffff;
		border: none;
		border-radius: var(--radius-sm);
		font-weight: 600;
		cursor: pointer;
	}

	.danger-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.delete-confirmation-box {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		padding: 0.5rem 0;
	}

	.delete-confirmation-box h3 {
		color: var(--danger);
		font-size: 1.1rem;
	}

	.delete-hint {
		font-size: 0.92rem;
		margin: 0;
		line-height: 1.45;
	}

	.confirm-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.6rem;
		margin-top: 0.5rem;
	}
</style>
