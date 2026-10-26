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
		counts = { all: 0, due: 0, week: 0, me: 0 },
		allCollapsed = false,
		onchange,
		onjump,
		ontogglecollapseall,
		onmanagecategories,
		onnewcategory
	}: {
		currentUserId?: string;
		members?: Array<{ id: string; name: string }>;
		categories?: FilterCategoryItem[];
		dueFilter?: DueFilterType;
		assigneeFilter?: AssigneeFilterType;
		categoryFilter?: string;
		counts?: { all?: number; due?: number; week?: number; me?: number };
		allCollapsed?: boolean;
		onchange?: (filters: { due: DueFilterType; assignee: AssigneeFilterType; category: string }) => void;
		onjump?: (categoryId: string) => void;
		ontogglecollapseall?: () => void;
		onmanagecategories?: () => void;
		onnewcategory?: () => void;
	} = $props();

	let isDropdownOpen = $state(false);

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

	const selectedCategory = $derived(
		categoryFilter === 'all' ? null : categories.find((c) => c.id === categoryFilter)
	);

	const showMeCard = $derived(
		Boolean(currentUserId && (members.length > 1 || (counts?.me !== undefined && counts.me > 0)))
	);
</script>

<!-- Konzept 4: Apple-Reminders-Style Smart Summary Cards -->
<div class="smart-dashboard" class:has-me={showMeCard} role="region" aria-label="Aufgaben-Übersicht">
	<!-- Alle / Offen -->
	<button
		type="button"
		class="smart-card"
		class:active={dueFilter === 'all' && assigneeFilter !== 'me'}
		onclick={() => {
			setDue('all');
			if (assigneeFilter === 'me') setAssignee('all');
		}}
		aria-label="Alle offenen Aufgaben anzeigen"
	>
		<div class="card-head">
			<span class="card-badge-icon icon-neutral">📋</span>
			<span class="card-val">{counts?.all ?? 0}</span>
		</div>
		<div class="card-name">Offen</div>
	</button>

	<!-- Fällig (mit Akzent & Alert) -->
	<button
		type="button"
		class="smart-card card-due"
		class:active={dueFilter === 'due'}
		class:has-alert={(counts?.due ?? 0) > 0}
		onclick={() => setDue(dueFilter === 'due' ? 'all' : 'due')}
		aria-label="Fällige Aufgaben filtern"
	>
		<div class="card-head">
			<span class="card-badge-icon icon-alert">⚠️</span>
			<span class="card-val val-alert">{counts?.due ?? 0}</span>
		</div>
		<div class="card-name">Fällig</div>
	</button>

	<!-- Diese Woche -->
	<button
		type="button"
		class="smart-card card-week"
		class:active={dueFilter === 'week'}
		onclick={() => setDue(dueFilter === 'week' ? 'all' : 'week')}
		aria-label="Aufgaben dieser Woche filtern"
	>
		<div class="card-head">
			<span class="card-badge-icon icon-week">📅</span>
			<span class="card-val">{counts?.week ?? 0}</span>
		</div>
		<div class="card-name">Diese Woche</div>
	</button>

	<!-- Meine Aufgaben -->
	{#if showMeCard}
		<button
			type="button"
			class="smart-card card-me"
			class:active={assigneeFilter === 'me'}
			onclick={() => setAssignee(assigneeFilter === 'me' ? 'all' : 'me')}
			aria-label="Meine Aufgaben filtern"
		>
			<div class="card-head">
				<span class="card-badge-icon icon-me">👤</span>
				<span class="card-val">{counts?.me ?? 0}</span>
			</div>
			<div class="card-name">Meine</div>
		</button>
	{/if}
</div>

<!-- Konzept 1 & 3: Einzeilige Filterleiste mit Bereichs-Dropdown + Personen-Filter + Quick-Jump -->
<div class="filter-toolbar">
	<!-- Bereichs-Picker Dropdown -->
	<div class="picker-wrapper">
		{#if !selectedCategory}
			<button
				type="button"
				class="picker-btn"
				class:open={isDropdownOpen}
				onclick={() => (isDropdownOpen = !isDropdownOpen)}
				aria-expanded={isDropdownOpen}
				aria-haspopup="true"
			>
				<span class="picker-icon">
					<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
					</svg>
				</span>
				<span class="picker-text">Alle Bereiche</span>
				<span class="picker-chevron" aria-hidden="true">{isDropdownOpen ? '▴' : '▾'}</span>
			</button>
		{:else}
			<div class="picker-active-group">
				<button
					type="button"
					class="picker-btn active"
					class:open={isDropdownOpen}
					onclick={() => (isDropdownOpen = !isDropdownOpen)}
					aria-expanded={isDropdownOpen}
					aria-haspopup="true"
				>
					<span class="picker-icon">
						<TaskIcon name={selectedCategory.icon} size={14} />
					</span>
					<span class="picker-text">{selectedCategory.name}</span>
					{#if selectedCategory.count !== undefined}
						<span class="picker-count">({selectedCategory.count})</span>
					{/if}
					<span class="picker-chevron" aria-hidden="true">{isDropdownOpen ? '▴' : '▾'}</span>
				</button>
				<button
					type="button"
					class="picker-clear-btn"
					onclick={() => setCategory('all')}
					title="Filter aufheben"
					aria-label="Filter aufheben"
				>
					✕
				</button>
			</div>
		{/if}

		{#if isDropdownOpen}
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<div
				class="dropdown-backdrop"
				onclick={() => (isDropdownOpen = false)}
				role="presentation"
			></div>

			<div class="dropdown-sheet" role="menu">
				<div class="dropdown-top-title">
					<span>Bereich wählen</span>
				</div>

				<div class="dropdown-scroll-list">
					<!-- Alle Bereiche -->
					<button
						type="button"
						class="dropdown-entry"
						class:selected={categoryFilter === 'all'}
						onclick={() => {
							setCategory('all');
							isDropdownOpen = false;
						}}
					>
						<span class="entry-left">
							<span class="entry-icon">
								<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
									<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
								</svg>
							</span>
							<span class="entry-label">Alle Bereiche</span>
						</span>
						<span class="entry-right">
							{#if counts?.all !== undefined}
								<span class="entry-badge">{counts.all}</span>
							{/if}
							{#if categoryFilter === 'all'}
								<span class="entry-check">✓</span>
							{/if}
						</span>
					</button>

					<div class="dropdown-sep"></div>

					<!-- Einzelne Bereiche -->
					{#each categories as cat (cat.id)}
						<div class="dropdown-entry-row">
							<button
								type="button"
								class="dropdown-entry"
								class:selected={categoryFilter === cat.id}
								onclick={() => {
									setCategory(cat.id);
									isDropdownOpen = false;
								}}
							>
								<span class="entry-left">
									<span class="entry-icon">
										<TaskIcon name={cat.icon} size={15} />
									</span>
									<span class="entry-label">{cat.name}</span>
								</span>
								<span class="entry-right">
									{#if cat.dueCount !== undefined && cat.dueCount > 0}
										<span class="entry-due-badge" title="{cat.dueCount} fällig">⚠️ {cat.dueCount}</span>
									{/if}
									{#if cat.count !== undefined}
										<span class="entry-badge">{cat.count}</span>
									{/if}
									{#if categoryFilter === cat.id}
										<span class="entry-check">✓</span>
									{/if}
								</span>
							</button>

							<!-- Konzept 3: Anchor Jump direkt zum Bereich -->
							{#if onjump}
								<button
									type="button"
									class="anchor-jump-action"
									onclick={(e) => {
										e.stopPropagation();
										onjump?.(cat.id);
										isDropdownOpen = false;
									}}
									title="Zu „{cat.name}“ scrollen"
									aria-label="Zu „{cat.name}“ scrollen"
								>
									↳
								</button>
							{/if}
						</div>
					{/each}

					<div class="dropdown-sep"></div>

					<div class="dropdown-footer-actions">
						{#if onnewcategory}
							<button
								type="button"
								class="footer-action-btn"
								onclick={() => {
									isDropdownOpen = false;
									onnewcategory?.();
								}}
							>
								<span class="action-symbol">+</span>
								<span>Neuer Bereich</span>
							</button>
						{/if}
						{#if onmanagecategories}
							<button
								type="button"
								class="footer-action-btn"
								onclick={() => {
									isDropdownOpen = false;
									onmanagecategories?.();
								}}
							>
								<span class="action-symbol">⚙️</span>
								<span>Bereiche verwalten</span>
							</button>
						{/if}
					</div>
				</div>
			</div>
		{/if}
	</div>

	<!-- Personen-Chips (falls mehr als 1 Mitglied) -->
	{#if members.length > 1}
		<div class="assignee-scroll-group" role="toolbar" aria-label="Zuständigkeit">
			<button
				type="button"
				class="chip-subtle"
				class:active={assigneeFilter === 'all'}
				onclick={() => setAssignee('all')}
			>
				Alle
			</button>
			<button
				type="button"
				class="chip-subtle"
				class:active={assigneeFilter === 'unassigned'}
				onclick={() => setAssignee(assigneeFilter === 'unassigned' ? 'all' : 'unassigned')}
			>
				Frei
			</button>
			{#each members as m (m.id)}
				<button
					type="button"
					class="chip-subtle"
					class:active={assigneeFilter === m.id}
					onclick={() => setAssignee(assigneeFilter === m.id ? 'all' : m.id)}
				>
					{m.name}
				</button>
			{/each}
		</div>
	{/if}

	<!-- Konzept 3: Akkordeon Alle aufklappen / zuklappen -->
	{#if ontogglecollapseall}
		<button
			type="button"
			class="collapse-all-btn"
			onclick={ontogglecollapseall}
			title={allCollapsed ? 'Alle Bereiche aufklappen' : 'Alle Bereiche einklappen'}
			aria-label={allCollapsed ? 'Alle Bereiche aufklappen' : 'Alle Bereiche einklappen'}
		>
			<span class="collapse-icon" aria-hidden="true">{allCollapsed ? '⊞' : '⊟'}</span>
			<span class="collapse-lbl">{allCollapsed ? 'Aufklappen' : 'Zuklappen'}</span>
		</button>
	{/if}
</div>

<style>
	/* === 1. SMART DASHBOARD CARDS (Konzept 4) === */
	.smart-dashboard {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.45rem;
		margin: 0.2rem 0 0.75rem;
	}

	.smart-dashboard.has-me {
		grid-template-columns: repeat(4, 1fr);
	}

	@media (max-width: 340px) {
		.smart-dashboard.has-me {
			grid-template-columns: repeat(2, 1fr);
		}
	}

	.smart-card {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: 13px;
		padding: 0.5rem 0.55rem;
		text-align: left;
		cursor: pointer;
		transition: all 0.15s ease;
		box-shadow: var(--shadow-sm);
		user-select: none;
		min-height: 56px;
	}

	.smart-card:hover {
		border-color: color-mix(in srgb, var(--accent) 40%, var(--line));
		transform: translateY(-1px);
	}

	.smart-card:active {
		transform: scale(0.98);
	}

	.card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.2rem;
		width: 100%;
	}

	.card-badge-icon {
		font-size: 0.88rem;
		line-height: 1;
	}

	.card-val {
		font-size: 1.15rem;
		font-weight: 700;
		color: var(--text);
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}

	.card-name {
		font-size: 0.68rem;
		font-weight: 600;
		color: var(--muted);
		text-transform: uppercase;
		letter-spacing: 0.03em;
		margin-top: 0.35rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* Card Active States */
	.smart-card.active {
		background: color-mix(in srgb, var(--accent) 9%, var(--card));
		border-color: var(--accent);
		box-shadow: 0 2px 8px color-mix(in srgb, var(--accent) 18%, transparent);
	}

	.smart-card.active .card-name {
		color: var(--accent);
	}

	/* Fällig Card Alert */
	.smart-card.card-due.has-alert:not(.active) {
		border-color: color-mix(in srgb, var(--danger) 45%, var(--line));
		background: color-mix(in srgb, var(--danger) 4%, var(--card));
	}

	.smart-card.card-due.has-alert .val-alert {
		color: var(--danger);
	}

	.smart-card.card-due.active {
		background: color-mix(in srgb, var(--danger) 10%, var(--card));
		border-color: var(--danger);
		box-shadow: 0 2px 8px color-mix(in srgb, var(--danger) 22%, transparent);
	}

	.smart-card.card-due.active .card-name,
	.smart-card.card-due.active .val-alert {
		color: var(--danger);
	}

	/* === 2. FILTER TOOLBAR & DROPDOWN (Konzept 1 & 3) === */
	.filter-toolbar {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		margin-bottom: 0.85rem;
		position: relative;
	}

	.picker-wrapper {
		position: relative;
		flex-shrink: 0;
	}

	.picker-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.38rem;
		padding: 0.34rem 0.72rem;
		border-radius: 9999px;
		border: 1px solid var(--line);
		background: var(--card);
		color: var(--text);
		font-size: 0.82rem;
		font-weight: 500;
		cursor: pointer;
		transition: all 0.15s ease;
		box-shadow: var(--shadow-sm);
		user-select: none;
	}

	.picker-btn:hover {
		border-color: var(--accent);
	}

	.picker-btn.open {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 6%, var(--card));
	}

	.picker-icon {
		display: inline-flex;
		align-items: center;
		color: var(--muted);
	}

	.picker-chevron {
		font-size: 0.75rem;
		opacity: 0.7;
		margin-left: 0.1rem;
	}

	/* Aktiver Bereich-Filter */
	.picker-active-group {
		display: inline-flex;
		align-items: center;
		background: var(--accent);
		color: #ffffff;
		border-radius: 9999px;
		box-shadow: 0 2px 6px color-mix(in srgb, var(--accent) 30%, transparent);
		padding-right: 0.25rem;
	}

	.picker-active-group .picker-btn.active {
		background: transparent;
		border: none;
		color: #ffffff;
		box-shadow: none;
		padding-right: 0.2rem;
	}

	.picker-active-group .picker-btn.active .picker-icon {
		color: #ffffff;
	}

	.picker-active-group .picker-count {
		font-size: 0.75rem;
		opacity: 0.9;
	}

	.picker-clear-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 20px;
		height: 20px;
		border-radius: 9999px;
		border: none;
		background: rgba(255, 255, 255, 0.22);
		color: #ffffff;
		font-size: 0.75rem;
		cursor: pointer;
		transition: background 0.15s ease;
	}

	.picker-clear-btn:hover {
		background: rgba(255, 255, 255, 0.35);
	}

	/* Dropdown Backdrop & Menu */
	.dropdown-backdrop {
		position: fixed;
		inset: 0;
		z-index: 990;
		background: transparent;
	}

	.dropdown-sheet {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		width: min(320px, calc(100vw - 32px));
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: 14px;
		box-shadow: var(--shadow-md);
		z-index: 1000;
		overflow: hidden;
		animation: popIn 0.15s cubic-bezier(0.16, 1, 0.3, 1);
	}

	@keyframes popIn {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.98);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	.dropdown-top-title {
		padding: 0.55rem 0.8rem 0.4rem;
		font-size: 0.72rem;
		font-weight: 700;
		color: var(--muted);
		text-transform: uppercase;
		letter-spacing: 0.04em;
		border-bottom: 1px solid var(--line);
		background: var(--surface-subtle);
	}

	.dropdown-scroll-list {
		max-height: 320px;
		overflow-y: auto;
		padding: 0.35rem;
	}

	.dropdown-entry-row {
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}

	.dropdown-entry {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.45rem 0.6rem;
		border-radius: 9px;
		border: none;
		background: transparent;
		color: var(--text);
		font-size: 0.84rem;
		cursor: pointer;
		text-align: left;
		transition: background 0.12s ease;
	}

	.dropdown-entry:hover {
		background: var(--surface-subtle);
	}

	.dropdown-entry.selected {
		background: color-mix(in srgb, var(--accent) 10%, var(--card));
		font-weight: 600;
		color: var(--accent);
	}

	.entry-left {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	.entry-label {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.entry-right {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		flex-shrink: 0;
	}

	.entry-badge {
		font-size: 0.75rem;
		color: var(--muted);
		background: var(--surface-subtle);
		padding: 0.1rem 0.4rem;
		border-radius: 9999px;
	}

	.entry-due-badge {
		font-size: 0.72rem;
		color: var(--danger);
		font-weight: 600;
	}

	.entry-check {
		color: var(--accent);
		font-weight: bold;
		font-size: 0.85rem;
	}

	.anchor-jump-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--muted);
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		border-radius: 7px;
		cursor: pointer;
		flex-shrink: 0;
		transition: all 0.12s ease;
	}

	.anchor-jump-action:hover {
		color: var(--accent);
		border-color: var(--accent);
		background: var(--accent-soft);
	}

	.dropdown-sep {
		height: 1px;
		background: var(--line);
		margin: 0.35rem 0.2rem;
	}

	.dropdown-footer-actions {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding-top: 0.1rem;
	}

	.footer-action-btn {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.4rem 0.6rem;
		border-radius: 8px;
		border: none;
		background: transparent;
		color: var(--muted);
		font-size: 0.8rem;
		font-weight: 500;
		cursor: pointer;
		text-align: left;
		transition: all 0.12s ease;
	}

	.footer-action-btn:hover {
		color: var(--text);
		background: var(--surface-subtle);
	}

	.action-symbol {
		font-size: 0.85rem;
		line-height: 1;
	}

	/* Personen-Chips */
	.assignee-scroll-group {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		overflow-x: auto;
		scrollbar-width: none;
		-webkit-overflow-scrolling: touch;
		padding: 0.1rem 0;
	}

	.assignee-scroll-group::-webkit-scrollbar {
		display: none;
	}

	.chip-subtle {
		display: inline-flex;
		align-items: center;
		padding: 0.3rem 0.65rem;
		border-radius: 9999px;
		border: 1px solid var(--line);
		background: transparent;
		color: var(--muted);
		font-size: 0.78rem;
		font-weight: 500;
		cursor: pointer;
		white-space: nowrap;
		transition: all 0.15s ease;
		user-select: none;
	}

	.chip-subtle:hover {
		color: var(--text);
		border-color: var(--muted);
	}

	.chip-subtle.active {
		background: var(--card);
		color: var(--text);
		border-color: var(--text);
		font-weight: 600;
		box-shadow: var(--shadow-sm);
	}

	/* Akkordeon Alle auf-/zuklappen Button */
	.collapse-all-btn {
		margin-left: auto;
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.32rem 0.55rem;
		border-radius: 8px;
		border: 1px solid var(--line);
		background: var(--card);
		color: var(--muted);
		font-size: 0.74rem;
		font-weight: 500;
		cursor: pointer;
		box-shadow: var(--shadow-sm);
		transition: all 0.15s ease;
		user-select: none;
	}

	.collapse-all-btn:hover {
		color: var(--text);
		border-color: var(--muted);
	}

	.collapse-icon {
		font-size: 0.82rem;
		line-height: 1;
	}

	@media (max-width: 480px) {
		.collapse-lbl {
			display: none;
		}
		.collapse-all-btn {
			padding: 0.32rem 0.45rem;
		}
	}
</style>
