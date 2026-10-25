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

	let isOpen = $state(false);
	let reactivatingId = $state<string | null>(null);

	const categoryMap = $derived(new Map<string, TaskCategory>(categories.map((c) => [c.id, c])));

	async function handleReactivate(task: Task) {
		if (reactivatingId) return;
		reactivatingId = task.id;
		try {
			await onreactivate?.(task);
		} finally {
			reactivatingId = null;
		}
	}
</script>

{#if tasks.length > 0}
	<section class="completed-section" aria-label="Erledigte Aufgaben">
		<button
			type="button"
			class="completed-toggle"
			aria-expanded={isOpen}
			onclick={() => (isOpen = !isOpen)}
		>
			<span class="toggle-icon" class:is-open={isOpen}>
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5">
					<polyline points="9 18 15 12 9 6" />
				</svg>
			</span>
			<span class="toggle-title">Erledigte Aufgaben</span>
			<span class="toggle-count">{tasks.length}</span>
		</button>

		{#if isOpen}
			<div class="completed-list">
				{#each tasks as task (task.id)}
					{@const cat = task.category || (task.categoryId ? categoryMap.get(task.categoryId) : undefined)}
					<div class="completed-item">
						<div class="item-left">
							<div class="checked-icon">
								<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3">
									<polyline points="20 6 9 17 4 12" />
								</svg>
							</div>
							<div class="item-info">
								<span class="task-title">{task.title}</span>
								<div class="item-meta">
									{#if cat}
										<span class="meta-tag">
											<TaskIcon name={cat.icon} size={12} />
											<span>{cat.name}</span>
										</span>
									{/if}
									{#if task.completedAt}
										<span class="meta-time">
											✓ {formatCompletedAt(task.completedAt)}
										</span>
									{/if}
									{#if task.completedBy}
										<span class="meta-user">
											👤 {task.completedBy}
										</span>
									{/if}
								</div>
							</div>
						</div>

						<button
							type="button"
							class="reactivate-btn"
							disabled={reactivatingId === task.id}
							onclick={() => handleReactivate(task)}
							title="Aufgabe wieder aktivieren"
						>
							{#if reactivatingId === task.id}
								...
							{:else}
								<span>↩</span>
								<span class="btn-text">Wiederherstellen</span>
							{/if}
						</button>
					</div>
				{/each}
			</div>
		{/if}
	</section>
{/if}

<style>
	.completed-section {
		margin-top: 1.5rem;
		border-top: 1px solid var(--line);
		padding-top: 0.75rem;
	}

	.completed-toggle {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding: 0.6rem 0.4rem;
		background: transparent;
		border: none;
		cursor: pointer;
		color: var(--muted);
		font-size: 0.92rem;
		font-weight: 600;
		text-align: left;
		border-radius: var(--radius-sm);
		transition: background 0.15s, color 0.15s;
	}

	.completed-toggle:hover {
		color: var(--text);
		background: var(--surface-subtle);
	}

	.toggle-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		transition: transform 0.2s ease;
	}

	.toggle-icon.is-open {
		transform: rotate(90deg);
	}

	.toggle-title {
		flex: 1;
	}

	.toggle-count {
		background: var(--surface-subtle);
		color: var(--muted);
		font-size: 0.76rem;
		font-weight: 600;
		padding: 0.15rem 0.5rem;
		border-radius: 999px;
	}

	.completed-list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-top: 0.6rem;
		padding-left: 0.25rem;
	}

	.completed-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		padding: 0.65rem 0.85rem;
		opacity: 0.82;
		transition: opacity 0.15s ease;
	}

	.completed-item:hover {
		opacity: 1;
	}

	.item-left {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
		min-width: 0;
		flex: 1;
	}

	.checked-icon {
		width: 20px;
		height: 20px;
		border-radius: 6px;
		background: var(--accent);
		color: #ffffff;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		margin-top: 2px;
	}

	.item-info {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
	}

	.task-title {
		font-size: 0.9rem;
		font-weight: 500;
		color: var(--muted);
		text-decoration: line-through;
		word-break: break-word;
	}

	.item-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.75rem;
		color: var(--muted);
	}

	.meta-tag {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		background: var(--surface-subtle);
		padding: 0.1rem 0.35rem;
		border-radius: 4px;
	}

	.reactivate-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.35rem 0.65rem;
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		color: var(--text);
		font-size: 0.78rem;
		font-weight: 500;
		cursor: pointer;
		flex-shrink: 0;
		transition: background 0.15s, border-color 0.15s;
	}

	.reactivate-btn:hover:not(:disabled) {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}

	.reactivate-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	@media (max-width: 480px) {
		.btn-text {
			display: none;
		}
	}
</style>
