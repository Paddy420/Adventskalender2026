<script lang="ts">
	import type { Task, TaskCategory } from '#lib/types.ts';
	import { computeDueStatus, formatDueDate, formatRecurrence } from './taskUtils.ts';

	let {
		task,
		category,
		assignedName,
		oncomplete,
		onedit
	}: {
		task: Task;
		category?: TaskCategory;
		assignedName?: string | null;
		oncomplete?: (task: Task) => void;
		onedit?: (task: Task) => void;
	} = $props();

	let isCompleting = $state(false);

	const dueStatus = $derived(task.dueStatus || computeDueStatus(task.dueDate));
	const dueDateFormatted = $derived(formatDueDate(task.dueDate));
	const recurrenceFormatted = $derived(formatRecurrence(task));
	const displayName = $derived(assignedName !== undefined ? assignedName : task.assignedUserName);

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

<li
	class="task-row"
	class:is-overdue={dueStatus === 'overdue'}
	class:is-today={dueStatus === 'today'}
	class:is-completing={isCompleting || task.isCompleted}
>
	<button
		type="button"
		class="check"
		class:checked={task.isCompleted || isCompleting}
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
		<div class="task-info">
			<span class="name" class:checked={task.isCompleted || isCompleting}>
				{task.title}
			</span>
			<div class="task-badges">
				{#if task.dueDate && dueDateFormatted}
					<span
						class="due-pill"
						class:overdue={dueStatus === 'overdue'}
						class:today={dueStatus === 'today'}
						class:soon={dueStatus === 'this_week'}
					>
						{#if dueStatus === 'overdue'}⚠️ {/if}{dueDateFormatted}
					</span>
				{/if}

				{#if recurrenceFormatted}
					<span class="sub-pill recurrence" title="Wiederholung">
						🔄 {recurrenceFormatted}
					</span>
				{/if}

				{#if displayName}
					<span class="sub-pill by" title={`Zugewiesen an ${displayName}`}>
						👤 {displayName}
					</span>
				{/if}

				{#if task.notes && task.notes.trim()}
					<span class="sub-pill notes" title={task.notes.trim()}>
						📝
					</span>
				{/if}
			</div>
		</div>
	</button>

	<button
		type="button"
		class="more"
		onclick={handleEditClick}
		aria-label={`Aufgabe „${task.title}“ bearbeiten`}
	>
		<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
			<circle cx="12" cy="12" r="1.5" />
			<circle cx="19" cy="12" r="1.5" />
			<circle cx="5" cy="12" r="1.5" />
		</svg>
	</button>
</li>

<style>
	.task-row {
		display: flex;
		align-items: stretch;
		border-top: 1px solid var(--line);
		transition: background 0.2s, opacity 0.2s;
	}

	.task-row:first-child {
		border-top: none;
	}

	.task-row.is-completing {
		opacity: 0.45;
		background: var(--surface-subtle);
	}

	.check {
		flex: 1;
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		border: none;
		border-radius: 0;
		background: transparent;
		padding: 0.75rem 0.85rem;
		text-align: left;
		min-height: 48px;
		cursor: pointer;
		font-family: inherit;
	}

	.check:hover {
		background: color-mix(in srgb, var(--surface-subtle) 40%, transparent);
	}

	.circle {
		width: 22px;
		height: 22px;
		flex: none;
		border: 2px solid color-mix(in srgb, var(--muted) 65%, transparent);
		border-radius: 50%;
		display: grid;
		place-items: center;
		font-size: 0.75rem;
		color: #fff;
		margin-top: 1px;
		transition: background 0.15s, border-color 0.15s;
	}

	.check:active .circle {
		background: var(--accent-soft);
		border-color: var(--accent);
	}

	.circle.checked {
		background: var(--accent);
		border-color: var(--accent);
	}

	.task-info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.name {
		font-size: 0.96rem;
		font-weight: 550;
		color: var(--text);
		line-height: 1.35;
		word-break: break-word;
		transition: color 0.15s, text-decoration 0.15s;
	}

	.name.checked {
		text-decoration: line-through;
		color: var(--muted);
	}

	.task-badges {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.45rem;
	}

	.due-pill {
		font-size: 0.74rem;
		font-weight: 600;
		padding: 0.1rem 0.45rem;
		border-radius: 999px;
		background: var(--surface-subtle);
		color: var(--muted);
		white-space: nowrap;
		line-height: 1.3;
	}

	.due-pill.today {
		background: #fef3c7;
		color: #92400e;
	}

	@media (prefers-color-scheme: dark) {
		.due-pill.today {
			background: #3a2b0c;
			color: #fde68a;
		}
	}

	.due-pill.overdue {
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 700;
	}

	.due-pill.soon {
		background: var(--accent-soft);
		color: var(--accent);
	}

	.sub-pill {
		font-size: 0.72rem;
		font-weight: 500;
		padding: 0.1rem 0.45rem;
		border-radius: 999px;
		background: var(--surface-subtle);
		color: var(--muted);
		white-space: nowrap;
		line-height: 1.3;
	}

	.sub-pill.recurrence {
		color: var(--text);
	}

	.sub-pill.by {
		color: var(--accent);
		font-weight: 600;
	}

	.sub-pill.notes {
		padding: 0.1rem 0.35rem;
	}

	.more {
		border: none;
		border-radius: 0;
		background: transparent;
		color: var(--muted);
		padding: 0 0.85rem;
		display: grid;
		place-items: center;
		cursor: pointer;
		transition: color 0.15s, background 0.15s;
	}

	.more:hover {
		color: var(--text);
		background: color-mix(in srgb, var(--surface-subtle) 50%, transparent);
	}
</style>