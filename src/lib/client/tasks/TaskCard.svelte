<script lang="ts">
	import type { Task, TaskCategory } from '#lib/types.ts';
	import { computeDueStatus, formatDueDate, formatRecurrence } from './taskUtils.ts';
	import SwipeRow from '../gestures/SwipeRow.svelte';

	let {
		task,
		category,
		assignedName,
		oncomplete,
		onedit,
		ondelete
	}: {
		task: Task;
		category?: TaskCategory;
		assignedName?: string | null;
		oncomplete?: (task: Task) => void;
		onedit?: (task: Task) => void;
		ondelete?: (task: Task) => void;
	} = $props();

	let isCompleting = $state(false);

	const dueStatus = $derived(task.dueStatus || computeDueStatus(task.dueDate));
	const dueDateFormatted = $derived(formatDueDate(task.dueDate));
	const recurrenceFormatted = $derived.by(() => {
		if (task.recurrenceType === 'seasonal') {
			return task.dueDate ? 'jährlich' : formatRecurrence(task);
		}
		if (task.recurrenceType === 'fixed' && task.dueDate) {
			const interval = task.recurrenceInterval ?? 1;
			return interval === 1 ? 'monatlich' : `alle ${interval} Mon.`;
		}
		return formatRecurrence(task);
	});
	const displayName = $derived(assignedName !== undefined ? assignedName : task.assignedUserName);
	const hasNotes = $derived(!!(task.notes && task.notes.trim()));
	const hasMeta = $derived(!!(task.dueDate && dueDateFormatted) || !!recurrenceFormatted || !!displayName);

	function handleCheckboxClick(e: MouseEvent) {
		e.stopPropagation();
		if (isCompleting) return;
		isCompleting = true;
		oncomplete?.(task);
	}

	function handleEditClick(e: MouseEvent) {
		e.stopPropagation();
		onedit?.(task);
	}
</script>

<SwipeRow
	as="li"
	class="task-row-wrapper"
	onswiperight={oncomplete ? () => oncomplete(task) : undefined}
	onswipeleft={ondelete ? () => ondelete(task) : undefined}
	leftLabel="Erledigt"
	rightLabel="Löschen"
>
	<div
		class="task-row"
		class:is-overdue={dueStatus === 'overdue'}
		class:is-today={dueStatus === 'today'}
		class:is-completing={isCompleting || task.isCompleted}
	>
		<!-- Checkbox links: exakt zentriert auf Zeile 1 des Titels -->
		<button
			type="button"
			class="check-btn"
			onclick={handleCheckboxClick}
			aria-label={`Aufgabe „${task.title}“ abhaken`}
		>
			<span class="circle" class:checked={task.isCompleted || isCompleting}>
				{#if task.isCompleted || isCompleting}
					<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3">
						<polyline points="20 6 9 17 4 12" />
					</svg>
				{/if}
			</span>
		</button>

		<!-- Hauptinhalt: Klick öffnet Bearbeiten-Modal -->
		<button
			type="button"
			class="task-body"
			onclick={handleEditClick}
			aria-label={`Aufgabe „${task.title}“ bearbeiten`}
		>
			<div class="title-row">
				<span class="name" class:checked={task.isCompleted || isCompleting}>
					{task.title}
				</span>
			</div>

			{#if hasNotes}
				<p class="notes-line">
					<svg class="notes-icon" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
						<polyline points="14 2 14 8 20 8" />
						<line x1="16" y1="13" x2="8" y2="13" />
						<line x1="16" y1="17" x2="8" y2="17" />
					</svg>
					<span class="notes-text">{task.notes!.trim()}</span>
				</p>
			{/if}

			{#if hasMeta}
				<div class="meta-row">
					{#if task.dueDate && dueDateFormatted}
						<span
							class="due-pill"
							class:overdue={dueStatus === 'overdue'}
							class:today={dueStatus === 'today'}
							class:soon={dueStatus === 'this_week'}
						>
							<svg class="pill-icon" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
								<rect width="18" height="18" x="3" y="4" rx="2" />
								<line x1="16" x2="16" y1="2" y2="6" />
								<line x1="8" x2="8" y1="2" y2="6" />
								<line x1="3" x2="21" y1="10" y2="10" />
							</svg>
							<span>{dueDateFormatted}</span>
						</span>
					{/if}

					{#if recurrenceFormatted}
						<span class="info-pill" title="Wiederholung">
							<svg class="pill-icon" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
								<path d="m17 2 4 4-4 4" />
								<path d="M3 11v-1a4 4 0 0 1 4-4h14" />
								<path d="m7 22-4-4 4-4" />
								<path d="M21 13v1a4 4 0 0 1-4 4H3" />
							</svg>
							<span>{recurrenceFormatted}</span>
						</span>
					{/if}

					{#if displayName}
						<span class="info-pill" title="Zuständig: {displayName}">
							<svg class="pill-icon" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
								<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
								<circle cx="12" cy="7" r="4" />
							</svg>
							<span>{displayName}</span>
						</span>
					{/if}
				</div>
			{/if}
		</button>

		<!-- 3-Punkte-Button rechts: exakt zentriert auf Zeile 1 des Titels -->
		<button
			type="button"
			class="more-btn"
			onclick={handleEditClick}
			aria-label={`Aufgabe „${task.title}“ bearbeiten`}
		>
			<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
				<circle cx="12" cy="12" r="1.5" />
				<circle cx="19" cy="12" r="1.5" />
				<circle cx="5" cy="12" r="1.5" />
			</svg>
		</button>
	</div>
</SwipeRow>

<style>
	.task-row {
		display: flex;
		align-items: center;
		transition: background 0.15s ease, opacity 0.2s ease;
		background: transparent;
		padding: 0.75rem 0.85rem;
		gap: 0.75rem;
		width: 100%;
	}

	.task-row:hover {
		background: color-mix(in srgb, var(--surface-subtle) 40%, transparent);
	}

	.task-row.is-completing {
		opacity: 0.4;
		background: var(--surface-subtle);
	}

	/* Checkbox Button: Vertikal perfekt zentriert zur gesamten Zeile */
	.check-btn {
		border: none;
		background: transparent;
		padding: 0;
		margin: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		align-self: center;
		flex: none;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}

	.circle {
		width: 20px;
		height: 20px;
		flex: none;
		border: 2px solid color-mix(in srgb, var(--muted) 60%, transparent);
		border-radius: 50%;
		display: grid;
		place-items: center;
		font-size: 0.75rem;
		color: #fff;
		transition: background 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
	}

	.check-btn:hover .circle {
		border-color: var(--accent);
	}

	.check-btn:active .circle {
		transform: scale(0.9);
		background: var(--accent-soft);
		border-color: var(--accent);
	}

	.circle.checked {
		background: var(--accent);
		border-color: var(--accent);
	}

	/* Hauptinhalt: Füllt den mittleren Raum exakt aus */
	.task-body {
		flex: 1;
		min-width: 0;
		border: none;
		background: transparent;
		padding: 0;
		margin: 0;
		text-align: left;
		cursor: pointer;
		font-family: inherit;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: flex-start;
		gap: 0.25rem;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}

	.title-row {
		display: flex;
		align-items: center;
		width: 100%;
		text-align: left;
	}

	.name {
		font-size: 0.95rem;
		font-weight: 550;
		color: var(--text);
		line-height: 1.35;
		word-break: break-word;
		transition: color 0.15s ease, text-decoration 0.15s ease;
	}

	.name.checked {
		text-decoration: line-through;
		color: var(--muted);
	}

	/* Notiz-Zeile: sauber integriert mit dezentem Icon */
	.notes-line {
		margin: 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.78rem;
		color: var(--muted);
		line-height: 1.35;
	}

	.notes-icon {
		flex: none;
		opacity: 0.65;
	}

	.notes-text {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		text-overflow: ellipsis;
		word-break: break-word;
	}

	/* Metadaten-Zeile */
	.meta-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.4rem;
		margin-top: 0.05rem;
	}

	.due-pill,
	.info-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.26rem;
		font-size: 0.72rem;
		font-weight: 500;
		line-height: 1.2;
		padding: 0.14rem 0.42rem;
		border-radius: 5px;
		background: var(--surface-subtle);
		color: var(--muted);
		white-space: nowrap;
	}

	.pill-icon {
		flex: none;
		opacity: 0.75;
	}

	/* Fälligkeits-Farben */
	.due-pill.overdue {
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 650;
	}

	.due-pill.overdue .pill-icon {
		opacity: 1;
	}

	.due-pill.today {
		background: color-mix(in srgb, #f59e0b 16%, var(--surface-subtle));
		color: #b45309;
		font-weight: 650;
	}

	.due-pill.today .pill-icon {
		opacity: 1;
	}

	@media (prefers-color-scheme: dark) {
		.due-pill.today {
			background: color-mix(in srgb, #f59e0b 22%, var(--card));
			color: #fbbf24;
		}
	}

	.due-pill.soon {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}

	.due-pill.soon .pill-icon {
		opacity: 0.95;
	}

	/* 3-Punkte-Button rechts: Vertikal zentriert zur gesamten Zeile */
	.more-btn {
		border: none;
		background: transparent;
		color: var(--muted);
		padding: 0;
		margin: 0;
		width: 28px;
		height: 28px;
		display: grid;
		place-items: center;
		cursor: pointer;
		align-self: center;
		flex: none;
		border-radius: 6px;
		transition: color 0.15s ease, background 0.15s ease;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}

	.more-btn:hover {
		color: var(--text);
		background: var(--surface-subtle);
	}

	.more-btn:active {
		background: color-mix(in srgb, var(--surface-subtle) 80%, transparent);
	}
</style>
