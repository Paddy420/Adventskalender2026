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

<div class="filters-container" aria-label="Aufgabenfilter">
	<!-- Fälligkeitsfilter -->
	<div class="filter-row" role="radiogroup" aria-label="Filter nach Fälligkeit">
		<button
			type="button"
			role="radio"
			aria-checked={dueFilter === 'all'}
			class="filter-chip"
			class:active={dueFilter === 'all'}
			onclick={() => setDue('all')}
		>
			<span>Alle</span>
			{#if counts?.all !== undefined}
				<span class="count-pill">{counts.all}</span>
			{/if}
		</button>

		<button
			type="button"
			role="radio"
			aria-checked={dueFilter === 'due'}
			class="filter-chip"
			class:active={dueFilter === 'due'}
			class:urgent-filter={true}
			onclick={() => setDue('due')}
		>
			<span>⚠️ Nur Fällige</span>
			{#if counts?.due !== undefined && counts.due > 0}
				<span class="count-pill alert">{counts.due}</span>
			{/if}
		</button>

		<button
			type="button"
			role="radio"
			aria-checked={dueFilter === 'week'}
			class="filter-chip"
			class:active={dueFilter === 'week'}
			onclick={() => setDue('week')}
		>
			<span>📅 Diese Woche</span>
			{#if counts?.week !== undefined}
				<span class="count-pill">{counts.week}</span>
			{/if}
		</button>
	</div>

	<!-- Personenfilter -->
	<div class="filter-row scrollable" role="radiogroup" aria-label="Filter nach Zuständigkeit">
		<button
			type="button"
			role="radio"
			aria-checked={assigneeFilter === 'all'}
			class="filter-chip subtle"
			class:active={assigneeFilter === 'all'}
			onclick={() => setAssignee('all')}
		>
			Alle Personen
		</button>

		{#if currentUserId}
			<button
				type="button"
				role="radio"
				aria-checked={assigneeFilter === 'me'}
				class="filter-chip subtle"
				class:active={assigneeFilter === 'me'}
				onclick={() => setAssignee('me')}
			>
				👤 Meine Aufgaben
			</button>
		{/if}

		<button
			type="button"
			role="radio"
			aria-checked={assigneeFilter === 'unassigned'}
			class="filter-chip subtle"
			class:active={assigneeFilter === 'unassigned'}
			onclick={() => setAssignee('unassigned')}
		>
			Offen / Niemand
		</button>

		{#each members as member}
			{#if member.id !== currentUserId}
				<button
					type="button"
					role="radio"
					aria-checked={assigneeFilter === member.id}
					class="filter-chip subtle"
					class:active={assigneeFilter === member.id}
					onclick={() => setAssignee(member.id)}
				>
					{member.name}
				</button>
			{/if}
		{/each}
	</div>
</div>

<style>
	.filters-container {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-bottom: 0.75rem;
	}

	.filter-row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		overflow-x: auto;
		-webkit-overflow-scrolling: touch;
		scrollbar-width: none;
		padding-bottom: 2px;
	}

	.filter-row::-webkit-scrollbar {
		display: none;
	}

	.filter-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.38rem 0.75rem;
		border-radius: 999px;
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		font-size: 0.82rem;
		font-weight: 500;
		color: var(--text);
		cursor: pointer;
		white-space: nowrap;
		flex-shrink: 0;
		transition: all 0.15s ease;
	}

	.filter-chip:hover {
		border-color: color-mix(in srgb, var(--accent) 30%, var(--line));
	}

	.filter-chip.active {
		background: var(--accent);
		color: #ffffff;
		border-color: var(--accent);
		font-weight: 600;
	}

	.filter-chip.subtle.active {
		background: var(--accent-soft);
		color: var(--accent);
		border-color: var(--accent);
		font-weight: 600;
	}

	.count-pill {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 0.72rem;
		min-width: 17px;
		height: 17px;
		padding: 0 4px;
		border-radius: 999px;
		background: var(--card);
		color: var(--text);
		line-height: 1;
	}

	.filter-chip.active .count-pill {
		background: rgba(255, 255, 255, 0.25);
		color: #ffffff;
	}

	.count-pill.alert {
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 700;
	}

	.filter-chip.active .count-pill.alert {
		background: #ffffff;
		color: var(--danger);
	}
</style>
