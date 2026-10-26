<script lang="ts">
	import TaskIcon from './TaskIcon.svelte';

	export type DueFilterType = 'all' | 'due' | 'week';
	export type AssigneeFilterType = 'all' | 'me' | 'unassigned' | string;

	export interface FilterCategoryItem {
		id: string;
		name: string;
		icon: string;
		count?: number;
		dueCount?: number;
	}

	let {
		currentUserId = '',
		members = [],
		categories = [],
		dueFilter = $bindable('all'),
		assigneeFilter = $bindable('all'),
		categoryFilter = $bindable('all'),
		counts,
		onchange
	}: {
		currentUserId?: string;
		members?: Array<{ id: string; name: string }>;
		categories?: FilterCategoryItem[];
		dueFilter?: DueFilterType;
		assigneeFilter?: AssigneeFilterType;
		categoryFilter?: string;
		counts?: { all?: number; due?: number; week?: number };
		onchange?: (filters: { due: DueFilterType; assignee: AssigneeFilterType; category: string }) => void;
	} = $props();

	function setDue(val: DueFilterType) {
		dueFilter = val;
		onchange?.({ due: dueFilter, assignee: assigneeFilter, category: categoryFilter });
	}

	function setAssignee(val: AssigneeFilterType) {
		assigneeFilter = val;
		onchange?.({ due: dueFilter, assignee: assigneeFilter, category: categoryFilter });
	}

	function setCategory(val: string) {
		categoryFilter = val;
		onchange?.({ due: dueFilter, assignee: assigneeFilter, category: categoryFilter });
	}
</script>

<div class="category-chips task-filter-chips" role="toolbar" aria-label="Aufgaben filtern">
	<!-- Fälligkeitsfilter -->
	<button
		type="button"
		class="chip"
		class:active={dueFilter === 'all' && assigneeFilter === 'all' && categoryFilter === 'all'}
		onclick={() => {
			setDue('all');
			setAssignee('all');
			setCategory('all');
		}}
	>
		Alle {#if counts?.all !== undefined}({counts.all}){/if}
	</button>

	<button
		type="button"
		class="chip"
		class:active={dueFilter === 'due'}
		class:alert={counts?.due !== undefined && counts.due > 0}
		onclick={() => setDue(dueFilter === 'due' ? 'all' : 'due')}
	>
		⚠️ Fällig {#if counts?.due !== undefined && counts.due > 0}({counts.due}){/if}
	</button>

	<button
		type="button"
		class="chip"
		class:active={dueFilter === 'week'}
		onclick={() => setDue(dueFilter === 'week' ? 'all' : 'week')}
	>
		📅 Diese Woche {#if counts?.week !== undefined}({counts.week}){/if}
	</button>

	<!-- Zuständigkeitsfilter (falls mehr als 1 Mitglied) -->
	{#if currentUserId}
		<button
			type="button"
			class="chip"
			class:active={assigneeFilter === 'me'}
			onclick={() => setAssignee(assigneeFilter === 'me' ? 'all' : 'me')}
		>
			👤 Meine Aufgaben
		</button>
	{/if}

	{#if members.length > 1}
		<button
			type="button"
			class="chip"
			class:active={assigneeFilter === 'unassigned'}
			onclick={() => setAssignee(assigneeFilter === 'unassigned' ? 'all' : 'unassigned')}
		>
			Nicht zugewiesen
		</button>

		{#each members as m (m.id)}
			{#if m.id !== currentUserId}
				<button
					type="button"
					class="chip"
					class:active={assigneeFilter === m.id}
					onclick={() => setAssignee(assigneeFilter === m.id ? 'all' : m.id)}
				>
					{m.name}
				</button>
			{/if}
		{/each}
	{/if}
</div>

<!-- Zeile 2: Kategorie-Filter (falls Kategorien vorhanden) -->
{#if categories && categories.length > 0}
	<div class="category-chips task-category-chips" role="toolbar" aria-label="Nach Bereich filtern">
		<button
			type="button"
			class="chip"
			class:active={categoryFilter === 'all'}
			onclick={() => setCategory('all')}
		>
			Alle Bereiche
		</button>

		{#each categories as cat (cat.id)}
			<button
				type="button"
				class="chip cat-chip"
				class:active={categoryFilter === cat.id}
				class:has-due={cat.dueCount !== undefined && cat.dueCount > 0}
				onclick={() => setCategory(categoryFilter === cat.id ? 'all' : cat.id)}
			>
				<span class="cat-chip-icon">
					<TaskIcon name={cat.icon} size={13} />
				</span>
				<span>{cat.name}</span>
				{#if cat.count !== undefined}
					<span class="cat-chip-count">({cat.count})</span>
				{/if}
				{#if cat.dueCount !== undefined && cat.dueCount > 0}
					<span class="cat-chip-due" title="{cat.dueCount} fällig">⚠️</span>
				{/if}
			</button>
		{/each}
	</div>
{/if}

<style>
	.task-filter-chips {
		padding: 0.1rem 0 0.2rem;
		margin-bottom: 0.35rem;
	}

	.task-category-chips {
		padding: 0 0 0.4rem;
		margin-bottom: 0.6rem;
	}

	.cat-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}

	.cat-chip-icon {
		display: inline-flex;
		align-items: center;
	}

	.cat-chip-count {
		opacity: 0.8;
		font-size: 0.72rem;
	}

	.cat-chip-due {
		font-size: 0.7rem;
	}

	.cat-chip.has-due:not(.active) {
		border-color: color-mix(in srgb, var(--danger) 35%, var(--line));
	}

	.chip.alert:not(.active) {
		background: var(--danger-soft);
		border-color: color-mix(in srgb, var(--danger) 35%, var(--line));
		color: var(--danger);
		font-weight: 600;
	}

	.chip.alert.active {
		background: var(--danger);
		border-color: var(--danger);
		color: #ffffff;
	}
</style>
