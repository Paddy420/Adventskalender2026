<script lang="ts">
	import type { Task, TaskCategory } from '#lib/types.ts';
	import TaskIcon from './TaskIcon.svelte';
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
	const activeCategory = $derived(category || task.category);
	const displayName = $derived(assignedName !== undefined ? assignedName : task.assignedUserName);

	function handleCheckboxClick(e: MouseEvent | KeyboardEvent) {
		e.stopPropagation();
		if (isCompleting) return;
		isCompleting = true;
		oncomplete?.(task);
	}

	function handleCardClick() {
		onedit?.(task);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			onedit?.(task);
		}
	}
</script>

<div
	class="task-card"
	class:is-overdue={dueStatus === 'overdue'}
	class:is-today={dueStatus === 'today'}
	class:is-completing={isCompleting || task.isCompleted}
	role="button"
	tabindex="0"
	onclick={handleCardClick}
	onkeydown={handleKeydown}
>
	<div class="checkbox-container">
		<button
			type="button"
			class="task-checkbox"
			class:checked={task.isCompleted || isCompleting}
			onclick={handleCheckboxClick}
			aria-label={`Aufgabe „${task.title}“ erledigen`}
		>
			{#if task.isCompleted || isCompleting}
				<svg viewBox="0 0 24 24" class="check-svg" fill="none" stroke="currentColor" stroke-width="3">
					<polyline points="20 6 9 17 4 12" />
				</svg>
			{/if}
		</button>
	</div>

	<div class="task-body">
		<div class="task-header-row">
			<span class="task-title" class:completed-title={task.isCompleted}>
				{task.title}
			</span>
		</div>

		{#if task.notes && task.notes.trim().length > 0}
			<p class="task-notes-preview">{task.notes.trim()}</p>
		{/if}

		<div class="task-badges">
			<!-- Bereichs-Badge falls vorhanden -->
			{#if activeCategory}
				<span class="badge category-badge" title={`Bereich: ${activeCategory.name}`}>
					<TaskIcon name={activeCategory.icon} size={13} strokeWidth={2.2} />
					<span>{activeCategory.name}</span>
				</span>
			{/if}

			<!-- Fälligkeits-Badge -->
			{#if task.dueDate && dueDateFormatted}
				<span
					class="badge due-badge"
					class:badge-overdue={dueStatus === 'overdue'}
					class:badge-today={dueStatus === 'today'}
					class:badge-soon={dueStatus === 'this_week'}
					class:badge-later={dueStatus === 'later'}
				>
					{#if dueStatus === 'overdue'}
						⚠️ {dueDateFormatted}
					{:else if dueStatus === 'today'}
						📅 Heute
					{:else}
						📅 {dueDateFormatted}
					{/if}
				</span>
			{/if}

			<!-- Rhythmus-Pille -->
			{#if recurrenceFormatted}
				<span class="badge recurrence-badge" title="Wiederholung">
					🔄 {recurrenceFormatted}
				</span>
			{/if}

			<!-- Zuweisungs-Badge -->
			{#if displayName}
				<span class="badge assignee-badge" title={`Zugewiesen an ${displayName}`}>
					👤 {displayName}
				</span>
			{:else}
				<span class="badge unassigned-badge" title="Niemand zugewiesen">
					👤 Niemand
				</span>
			{/if}
		</div>
	</div>
</div>

<style>
	.task-card {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		padding: 0.85rem 0.95rem;
		cursor: pointer;
		position: relative;
		transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease, opacity 0.2s ease;
		user-select: none;
	}

	.task-card:hover {
		border-color: color-mix(in srgb, var(--accent) 40%, var(--line));
		box-shadow: var(--shadow-sm);
	}

	.task-card:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.task-card.is-completing {
		opacity: 0.45;
		transform: scale(0.99);
	}

	.checkbox-container {
		display: flex;
		align-items: center;
		padding-top: 2px;
	}

	.task-checkbox {
		width: 22px;
		height: 22px;
		border-radius: 6px;
		border: 2px solid var(--line);
		background: var(--surface-subtle);
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		padding: 0;
		transition: all 0.15s ease;
		color: #ffffff;
	}

	.task-card:hover .task-checkbox {
		border-color: var(--accent);
	}

	.task-checkbox.checked {
		background: var(--accent);
		border-color: var(--accent);
	}

	.check-svg {
		width: 14px;
		height: 14px;
	}

	.task-body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.task-header-row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.task-title {
		font-weight: 600;
		font-size: 0.975rem;
		line-height: 1.35;
		color: var(--text);
		word-break: break-word;
	}

	.completed-title {
		text-decoration: line-through;
		color: var(--muted);
	}

	.task-notes-preview {
		margin: 0;
		font-size: 0.85rem;
		line-height: 1.4;
		color: var(--muted);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		word-break: break-word;
	}

	.task-badges {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem 0.5rem;
		align-items: center;
		margin-top: 0.15rem;
	}

	.badge {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font-size: 0.76rem;
		font-weight: 500;
		padding: 0.18rem 0.48rem;
		border-radius: 6px;
		white-space: nowrap;
		line-height: 1.25;
	}

	.category-badge {
		background: var(--surface-subtle);
		color: var(--text);
		border: 1px solid var(--line);
	}

	.due-badge {
		background: var(--surface-subtle);
		color: var(--muted);
	}

	.due-badge.badge-overdue {
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 600;
	}

	.due-badge.badge-today {
		background: #fef3c7;
		color: #92400e;
		font-weight: 600;
	}

	@media (prefers-color-scheme: dark) {
		.due-badge.badge-today {
			background: #382907;
			color: #fde68a;
		}
	}

	.due-badge.badge-soon {
		background: var(--accent-soft);
		color: var(--accent);
	}

	.recurrence-badge {
		background: var(--surface-subtle);
		color: var(--text);
		border: 1px solid var(--line);
	}

	.assignee-badge {
		background: var(--surface-subtle);
		color: var(--accent);
		font-weight: 600;
	}

	.unassigned-badge {
		color: var(--muted);
		opacity: 0.75;
		font-size: 0.73rem;
	}
</style>
