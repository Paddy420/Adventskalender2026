<script lang="ts">
	import type { Task, TaskCategory } from '#lib/types.ts';
	import TaskIcon from './TaskIcon.svelte';
	import { formatCompletedAt } from './taskUtils.ts';

	let {
		tasks = [],
		categories = [],
		onreactivate
	}: {
		tasks: Task[];
		categories?: TaskCategory[];
		onreactivate?: (task: Task) => void | Promise<void>;
	} = $props();

	let showDone = $state(false);
	let reactivatingId = $state<string | null>(null);

	const categoryMap = $derived(new Map<string, TaskCategory>(categories.map((c) => [c.id, c])));

	async function handleReactivate(task: Task) {
		const targetId = task.id || (task as any).taskId;
		if (reactivatingId) return;
		reactivatingId = targetId;
		try {
			await onreactivate?.(task);
		} finally {
			reactivatingId = null;
		}
	}
</script>

{#if tasks.length > 0}
	<section class="done-section" aria-label="Erledigte Aufgaben">
		<div class="done-bar">
			<button class="done-toggle" onclick={() => (showDone = !showDone)} aria-expanded={showDone}>
				<span class="done-check-icon">✓</span>
				<span>Erledigt ({tasks.length})</span>
				<span class="chevron">{showDone ? '▴' : '▾'}</span>
			</button>
		</div>

		{#if showDone}
			<ul class="done-list">
				{#each tasks as task (task.completionId ? `${task.id}-${task.completionId}` : task.id)}
					{@const cat = task.category || (task.categoryId ? categoryMap.get(task.categoryId) : undefined)}
					{@const taskId = task.id || (task as any).taskId}
					<li class="done-item">
						<button
							type="button"
							class="check checked"
							disabled={reactivatingId === taskId}
							onclick={() => handleReactivate(task)}
							title="Aufgabe wieder öffnen"
						>
							<span class="circle checked">
								<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3">
									<polyline points="20 6 9 17 4 12" />
								</svg>
							</span>
							<div class="done-info">
								<span class="name">{task.title || (task as any).taskTitle || ''}</span>
								<div class="meta-row">
									{#if cat}
										<span class="meta-cat">
											<TaskIcon name={cat.icon} size={11} />
											<span>{cat.name}</span>
										</span>
									{/if}
									{#if task.completedAt}
										<span class="meta-time">{formatCompletedAt(task.completedAt)}</span>
									{/if}
								</div>
							</div>
						</button>

						<button
							type="button"
							class="undo-inline-btn"
							disabled={reactivatingId === taskId}
							onclick={() => handleReactivate(task)}
							title="Aufgabe wieder öffnen"
						>
							{#if reactivatingId === taskId}
								…
							{:else}
								<span>Wiederherstellen</span>
							{/if}
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}

<style>
	.done-section {
		margin-top: 1.25rem;
		display: grid;
		gap: 0.45rem;
	}

	.done-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		background: var(--surface-subtle);
		border-radius: var(--radius-sm);
		padding: 0.3rem 0.65rem;
	}

	.done-toggle {
		border: none;
		background: transparent;
		padding: 0.25rem 0;
		color: var(--muted);
		font-size: 0.86rem;
		font-weight: 600;
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		cursor: pointer;
		font-family: inherit;
		width: 100%;
		justify-content: flex-start;
	}

	.done-check-icon {
		color: var(--accent);
		font-weight: 700;
	}

	.chevron {
		margin-left: auto;
		font-size: 0.8rem;
	}

	.done-list {
		list-style: none;
		margin: 0;
		padding: 0;
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		overflow: hidden;
		box-shadow: var(--shadow-sm);
	}

	.done-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		border-top: 1px solid var(--line);
		padding-right: 0.75rem;
	}

	.done-item:first-child {
		border-top: none;
	}

	.check {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		border: none;
		background: transparent;
		padding: 0.65rem 0.85rem;
		text-align: left;
		cursor: pointer;
		font-family: inherit;
	}

	.circle {
		width: 22px;
		height: 22px;
		flex: none;
		border: 2px solid var(--accent);
		background: var(--accent);
		border-radius: 50%;
		display: grid;
		place-items: center;
		font-size: 0.75rem;
		color: #fff;
	}

	.done-info {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-width: 0;
		flex: 1;
	}

	.name {
		font-size: 0.94rem;
		font-weight: 500;
		text-decoration: line-through;
		color: var(--muted);
		word-break: break-word;
	}

	.meta-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-size: 0.72rem;
		color: var(--muted);
	}

	.meta-cat {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
	}

	.undo-inline-btn {
		font-size: 0.76rem;
		font-weight: 600;
		padding: 0.3rem 0.65rem;
		border-radius: 8px;
		background: var(--card);
		border: 1px solid var(--line);
		color: var(--accent);
		cursor: pointer;
		white-space: nowrap;
		transition: background 0.15s, border-color 0.15s;
		font-family: inherit;
	}

	.undo-inline-btn:hover {
		background: var(--accent-soft);
		border-color: var(--accent);
	}
</style>