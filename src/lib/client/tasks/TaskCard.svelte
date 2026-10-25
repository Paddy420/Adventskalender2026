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

<li
	class="task-row"
	class:is-overdue={dueStatus === 'overdue'}
	class:is-today={dueStatus === 'today'}
	class:is-completing={isCompleting || task.isCompleted}
>
	<button
		type="button"
		class="check-btn"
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
	</button>

	<button
		type="button"
		class="task-main"
		onclick={handleEditClick}
		aria-label={`Aufgabe „${task.title}“ bearbeiten`}
	>
		<span class="name" class:checked={task.isCompleted || isCompleting}>
			{task.title}
		</span>

		{#if hasNotes}
			<p class="notes-preview">
				{task.notes!.trim()}
			</p>
		{/if}

		{#if hasMeta}
			<div class="task-meta">
				{#if task.dueDate && dueDateFormatted}
					<span
						class="meta-badge due-badge"
						class:overdue={dueStatus === 'overdue'}
						class:today={dueStatus === 'today'}
						class:soon={dueStatus === 'this_week'}
					>
						<svg class="meta-icon" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<rect width="18" height="18" x="3" y="4" rx="2" />
							<line x1="16" x2="16" y1="2" y2="6" />
							<line x1="8" x2="8" y1="2" y2="6" />
							<line x1="3" x2="21" y1="10" y2="10" />
						</svg>
						<span>{dueDateFormatted}</span>
					</span>
				{/if}

				{#if recurrenceFormatted}
					<span class="meta-badge repeat-badge" title="Wiederholung">
						<svg class="meta-icon" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<path d="m17 2 4 4-4 4" />
							<path d="M3 11v-1a4 4 0 0 1 4-4h14" />
							<path d="m7 22-4-4 4-4" />
							<path d="M21 13v1a4 4 0 0 1-4 4H3" />
						</svg>
						<span>{recurrenceFormatted}</span>
					</span>
				{/if}

				{#if displayName}
					<span class="meta-badge user-badge" title="Zuständig: {displayName}">
						<svg class="meta-icon" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
							<circle cx="12" cy="7" r="4" />
						</svg>
						<span>{displayName}</span>
					</span>
				{/if}
			</div>
		{/if}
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
		align-items: flex-start;
		border-top: 1px solid var(--line);
		transition: background 0.15s ease, opacity 0.2s ease;
		background: transparent;
	}

	.task-row:first-child {
		border-top: none;
	}

	.task-row:hover {
		background: color-mix(in srgb, var(--surface-subtle) 40%, transparent);
	}

	.task-row.is-completing {
		opacity: 0.4;
		background: var(--surface-subtle);
	}

	.check-btn {
		border: none;
		background: transparent;
		padding: 0.8rem 0.35rem 0.8rem 0.85rem;
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		align-self: flex-start;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}

	.circle {
		width: 21px;
		height: 21px;
		flex: none;
		border: 2px solid color-mix(in srgb, var(--muted) 60%, transparent);
		border-radius: 50%;
		display: grid;
		place-items: center;
		font-size: 0.75rem;
		color: #fff;
		margin-top: 1px;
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

	.task-main {
		flex: 1;
		min-width: 0;
		border: none;
		background: transparent;
		padding: 0.78rem 0.4rem 0.78rem 0.25rem;
		text-align: left;
		cursor: pointer;
		font-family: inherit;
		display: flex;
		flex-direction: column;
		gap: 0.28rem;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}

	.name {
		font-size: 0.96rem;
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

	.notes-preview {
		margin: 0;
		font-size: 0.8rem;
		color: var(--muted);
		line-height: 1.35;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		text-overflow: ellipsis;
		word-break: break-word;
	}

	.task-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.45rem;
		margin-top: 0.12rem;
	}

	.meta-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		font-size: 0.73rem;
		font-weight: 500;
		line-height: 1.25;
		padding: 0.16rem 0.45rem;
		border-radius: 6px;
		background: var(--surface-subtle);
		color: var(--muted);
		white-space: nowrap;
	}

	.meta-icon {
		flex: none;
		opacity: 0.78;
	}

	/* Fälligkeits-Varianten */
	.due-badge.overdue {
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 650;
	}

	.due-badge.overdue .meta-icon {
		opacity: 1;
	}

	.due-badge.today {
		background: color-mix(in srgb, #f59e0b 16%, var(--surface-subtle));
		color: #b45309;
		font-weight: 650;
	}

	.due-badge.today .meta-icon {
		opacity: 1;
	}

	@media (prefers-color-scheme: dark) {
		.due-badge.today {
			background: color-mix(in srgb, #f59e0b 22%, var(--card));
			color: #fbbf24;
		}
	}

	.due-badge.soon {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}

	.due-badge.soon .meta-icon {
		opacity: 0.95;
	}

	.more {
		border: none;
		background: transparent;
		color: var(--muted);
		padding: 0;
		width: 36px;
		height: 36px;
		margin-top: 0.55rem;
		margin-right: 0.35rem;
		border-radius: 8px;
		display: grid;
		place-items: center;
		cursor: pointer;
		align-self: flex-start;
		flex: none;
		transition: color 0.15s ease, background 0.15s ease;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}

	.more:hover {
		color: var(--text);
		background: color-mix(in srgb, var(--surface-subtle) 60%, transparent);
	}

	.more:active {
		background: var(--surface-subtle);
	}
</style>