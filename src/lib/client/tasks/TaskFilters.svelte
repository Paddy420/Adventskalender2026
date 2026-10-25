<script lang="ts">
	export type DueFilterType = 'all' | 'due' | 'week';
	export type AssigneeFilterType = 'all' | 'me' | 'unassigned' | string;

	let {
		currentUserId = '',
		members = [],
		dueFilter = $bindable('all'),
		assigneeFilter = $bindable('all'),
		counts,
		onchange
	}: {
		currentUserId?: string;
		members?: Array<{ id: string; name: string }>;
		dueFilter?: DueFilterType;
		assigneeFilter?: AssigneeFilterType;
		counts?: { all?: number; due?: number; week?: number };
		onchange?: (filters: { due: DueFilterType; assignee: AssigneeFilterType }) => void;
	} = $props();

	function setDue(val: DueFilterType) {
		dueFilter = val;
		onchange?.({ due: dueFilter, assignee: assigneeFilter });
	}

	function setAssignee(val: AssigneeFilterType) {
		assigneeFilter = val;
		onchange?.({ due: dueFilter, assignee: assigneeFilter });
	}
</script>

<div class="category-chips task-filter-chips" role="toolbar" aria-label="Aufgaben filtern">
	<!-- Fälligkeitsfilter -->
	<button
		type="button"
		class="chip"
		class:active={dueFilter === 'all' && assigneeFilter === 'all'}
		onclick={() => {
			setDue('all');
			setAssignee('all');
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

<style>
	.task-filter-chips {
		padding: 0.1rem 0 0.4rem;
		margin-bottom: 0.6rem;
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