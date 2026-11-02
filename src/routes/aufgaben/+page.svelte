<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import type { PageProps } from './$types';
	import type { Task, TaskCategory } from '#lib/types.ts';
	import AppTabs from '#lib/client/AppTabs.svelte';
	import {
		taskStore,
		TaskIcon,
		TaskCard,
		TaskModal,
		CategoryModal,
		TaskFilters,
		CompletedSection,
		computeDueStatus
	} from '#lib/client/tasks/index.ts';

	let { data }: PageProps = $props();

	// Ansicht: 'tasks' (Aufgabenliste) oder 'categories' (Bereiche verwalten)
	let activeView = $state<'tasks' | 'categories'>('tasks');

	// Filter-Zustand
	let dueFilter = $state<'all' | 'due' | 'week'>('all');
	let assigneeFilter = $state<string>('all');
	let categoryFilter = $state<string>('all');

	// Akkordeon-Zustand (gemerkt in localStorage)
	const COLLAPSED_STORAGE_KEY = 'haushalt_tasks_collapsed_categories';
	let collapsedCategories = $state<Record<string, boolean>>({});

	function toggleCategory(catId: string) {
		const next = !collapsedCategories[catId];
		collapsedCategories = { ...collapsedCategories, [catId]: next };
		try {
			localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(collapsedCategories));
		} catch {
			/* ignore */
		}
	}

	function setCategoryFilter(catId: string) {
		categoryFilter = catId;
		if (catId !== 'all') {
			// Automatisch aufklappen, falls zuvor zugeklappt
			if (collapsedCategories[catId]) {
				collapsedCategories = { ...collapsedCategories, [catId]: false };
				try {
					localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(collapsedCategories));
				} catch {
					/* ignore */
				}
			}
		}
	}

	const allCollapsed = $derived(
		taskStore.categories.length > 0 &&
		taskStore.categories.every((c) => Boolean(collapsedCategories[c.id]))
	);

	function toggleCollapseAll() {
		const allCatIds = taskStore.categories.map((c) => c.id);
		const anyOpen = allCatIds.some((id) => !collapsedCategories[id]);
		const nextState: Record<string, boolean> = {};
		for (const id of allCatIds) {
			nextState[id] = anyOpen;
		}
		collapsedCategories = nextState;
		try {
			localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(collapsedCategories));
		} catch {
			/* ignore */
		}
	}

	function jumpToCategory(catId: string) {
		if (collapsedCategories[catId]) {
			collapsedCategories = { ...collapsedCategories, [catId]: false };
			try {
				localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(collapsedCategories));
			} catch {
				/* ignore */
			}
		}
		if (categoryFilter !== 'all' && categoryFilter !== catId) {
			categoryFilter = 'all';
		}
		tick().then(() => {
			const el = document.getElementById(`cat-group-${catId}`);
			if (el) {
				el.scrollIntoView({ behavior: 'smooth', block: 'start' });
				el.classList.add('highlight-pulse');
				setTimeout(() => el.classList.remove('highlight-pulse'), 1500);
			}
		});
	}

	// Toast-Benachrichtigung
	let toast = $state<{ text: string; undo?: () => void } | null>(null);
	let toastTimer: ReturnType<typeof setTimeout>;

	function showToast(text: string, undo?: () => void) {
		clearTimeout(toastTimer);
		toast = { text, undo };
		toastTimer = setTimeout(() => (toast = null), 5000);
	}

	// Modals
	let isTaskModalOpen = $state(false);
	let editingTask = $state<Task | null>(null);
	let defaultCategoryId = $state<string | undefined>(undefined);

	let isCategoryModalOpen = $state(false);
	let editingCategory = $state<TaskCategory | null>(null);

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		const v = params.get('view') || params.get('tab');
		if (v === 'bereiche' || v === 'categories') {
			activeView = 'categories';
		}

		try {
			const saved = localStorage.getItem(COLLAPSED_STORAGE_KEY);
			if (saved) {
				collapsedCategories = JSON.parse(saved);
			}
		} catch {
			/* ignore storage errors */
		}

		if (data.categories) {
			taskStore.categories = data.categories;
		}
		if (data.tasks) {
			taskStore.tasks = data.tasks;
		}
		if (data.completed) {
			taskStore.completedTasks = data.completed as any;
		}
		taskStore.start();
	});

	onDestroy(() => {
		taskStore.stop();
	});

	function setView(view: 'tasks' | 'categories') {
		activeView = view;
		const url = new URL(window.location.href);
		if (view === 'categories') {
			url.searchParams.set('view', 'bereiche');
		} else {
			url.searchParams.delete('view');
			url.searchParams.delete('tab');
		}
		history.replaceState({}, '', url.pathname + url.search);
	}

	// Aktive Aufgaben (nicht erledigt, nicht gelöscht)
	const activeTasks = $derived(taskStore.tasks.filter((t) => !t.isCompleted && !t.deleted));

	// Zähler für Fälligkeiten
	const counts = $derived.by(() => {
		let all = 0;
		let due = 0;
		let week = 0;
		let me = 0;

		for (const t of activeTasks) {
			all++;
			const st = t.dueStatus || computeDueStatus(t.dueDate);
			if (st === 'overdue' || st === 'today') {
				due++;
				week++;
			} else if (st === 'this_week') {
				week++;
			}
			if (t.assignedTo === data.user.id) {
				me++;
			}
		}

		return { all, due, week, me };
	});

	// Aufgabenfilterung
	const filteredTasks = $derived.by(() => {
		return activeTasks.filter((t) => {
			const st = t.dueStatus || computeDueStatus(t.dueDate);

			// Fälligkeit
			if (dueFilter === 'due' && st !== 'overdue' && st !== 'today') {
				return false;
			}
			if (dueFilter === 'week' && st !== 'overdue' && st !== 'today' && st !== 'this_week') {
				return false;
			}

			// Zuständigkeit
			if (assigneeFilter === 'me' && t.assignedTo !== data.user.id) {
				return false;
			}
			if (assigneeFilter === 'unassigned' && t.assignedTo) {
				return false;
			}
			if (
				assigneeFilter !== 'all' &&
				assigneeFilter !== 'me' &&
				assigneeFilter !== 'unassigned' &&
				t.assignedTo !== assigneeFilter
			) {
				return false;
			}

			return true;
		});
	});

	// Sortierung nach Dringlichkeit
	function urgencyRank(task: Task): number {
		const st = task.dueStatus || computeDueStatus(task.dueDate);
		switch (st) {
			case 'overdue':
				return 1;
			case 'today':
				return 2;
			case 'this_week':
				return 3;
			case 'later':
				return 4;
			case 'none':
			default:
				return 5;
		}
	}

	// Kategorie-Filter Daten (Chips)
	const filterCategories = $derived.by(() => {
		const cats = [...taskStore.categories].sort((a, b) => a.sortOrder - b.sortOrder);
		return cats.map((cat) => {
			const tasksInCat = activeTasks.filter((t) => t.categoryId === cat.id);
			const dueInCat = tasksInCat.filter((t) => {
				const st = t.dueStatus || computeDueStatus(t.dueDate);
				return st === 'overdue' || st === 'today';
			}).length;
			return {
				id: cat.id,
				name: cat.name,
				icon: cat.icon,
				count: tasksInCat.length,
				dueCount: dueInCat
			};
		});
	});

	// Gruppierung nach Kategorien/Bereichen
	const categoriesWithTasks = $derived.by(() => {
		const cats = [...taskStore.categories].sort((a, b) => a.sortOrder - b.sortOrder);
		const targetCats = categoryFilter === 'all'
			? cats
			: cats.filter((c) => c.id === categoryFilter);

		return targetCats.map((cat) => {
			const catTasks = filteredTasks
				.filter((t) => t.categoryId === cat.id)
				.sort((a, b) => {
					const rA = urgencyRank(a);
					const rB = urgencyRank(b);
					if (rA !== rB) return rA - rB;
					if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
					if (a.dueDate) return -1;
					if (b.dueDate) return 1;
					return a.createdAt - b.createdAt;
				});

			const allTasksInCat = activeTasks.filter((t) => t.categoryId === cat.id);
			const dueTasksInCat = allTasksInCat.filter((t) => {
				const st = t.dueStatus || computeDueStatus(t.dueDate);
				return st === 'overdue' || st === 'today';
			});

			return {
				category: cat,
				tasks: catTasks,
				totalCount: allTasksInCat.length,
				dueCount: dueTasksInCat.length
			};
		});
	});

	// Aufgaben ohne gültige Kategorie
	const unassignedCategoryTasks = $derived.by(() => {
		if (categoryFilter !== 'all' && categoryFilter !== 'unassigned') {
			return [];
		}
		const catIds = new Set(taskStore.categories.map((c) => c.id));
		return filteredTasks
			.filter((t) => !catIds.has(t.categoryId))
			.sort((a, b) => urgencyRank(a) - urgencyRank(b));
	});

	// Erledigte Aufgaben (gefiltert nach aktuellem Kategorie-Filter)
	const filteredCompletedTasks = $derived.by(() => {
		if (categoryFilter === 'all') {
			return taskStore.completedTasks;
		}
		if (categoryFilter === 'unassigned') {
			const catIds = new Set(taskStore.categories.map((c) => c.id));
			return taskStore.completedTasks.filter((t) => !t.categoryId || !catIds.has(t.categoryId));
		}
		return taskStore.completedTasks.filter((t) => t.categoryId === categoryFilter);
	});

	// Aktionen
	function openNewTaskModal(catId?: string) {
		editingTask = null;
		defaultCategoryId = catId || taskStore.categories[0]?.id;
		isTaskModalOpen = true;
	}

	function openEditTaskModal(task: Task) {
		editingTask = task;
		defaultCategoryId = task.categoryId;
		isTaskModalOpen = true;
	}

	function openNewCategoryModal() {
		editingCategory = null;
		isCategoryModalOpen = true;
	}

	function openEditCategoryModal(cat: TaskCategory) {
		editingCategory = cat;
		isCategoryModalOpen = true;
	}

	async function handleSaveTask(taskData: any) {
		await taskStore.saveTask(taskData);
		isTaskModalOpen = false;
		showToast(taskData.id ? `„${taskData.title}“ aktualisiert` : `„${taskData.title}“ angelegt`);
	}

	async function handleDeleteTask(taskId: string) {
		const t = taskStore.tasks.find((x) => x.id === taskId);
		const title = t?.title || 'Aufgabe';
		const backup = t ? { ...t } : null;
		await taskStore.deleteTask(taskId);
		isTaskModalOpen = false;
		showToast(
			`„${title}“ gelöscht`,
			backup
				? async () => {
						await taskStore.saveTask({ ...backup, deleted: false });
				  }
				: undefined
		);
	}

	async function handleTaskComplete(task: Task) {
		await taskStore.completeTask(task);
		showToast(`„${task.title}“ erledigt`, () => {
			void taskStore.undoLast();
		});
	}

	async function handleSaveCategory(catData: { id?: string; name: string; icon: string }) {
		await taskStore.saveCategory(catData);
		isCategoryModalOpen = false;
		showToast(`Bereich „${catData.name}“ gespeichert`);
	}

	async function handleDeleteCategory(categoryId: string, targetCategoryId?: string) {
		const cat = taskStore.categories.find((c) => c.id === categoryId);
		const name = cat?.name || 'Bereich';
		await taskStore.deleteCategory(categoryId, targetCategoryId);
		isCategoryModalOpen = false;
		showToast(`Bereich „${name}“ gelöscht`);
	}
</script>

<svelte:head>
	<title>{activeView === 'tasks' ? 'Aufgaben' : 'Bereiche'} · Haushaltsplaner</title>
</svelte:head>

<main class="page list-page">
	<header class="topbar">
		<div class="title-group">
			{#if activeView === 'categories'}
				<button
					type="button"
					class="header-back-btn"
					onclick={() => setView('tasks')}
					aria-label="Zurück zu Aufgaben"
					title="Zurück zu Aufgaben"
				>
					<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
						<path d="M19 12H5M12 19l-7-7 7-7" />
					</svg>
				</button>
				<h1>Bereiche</h1>
			{:else}
				<h1>Aufgaben</h1>
			{/if}
		</div>

		<div class="header-actions">
			{#if activeView === 'tasks'}
				<button
					type="button"
					class="header-icon-btn"
					onclick={() => setView('categories')}
					aria-label="Bereiche verwalten"
					title="Bereiche verwalten"
				>
					<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
						<path d="M2 10h20" />
					</svg>
				</button>
			{:else}
				<button type="button" class="primary sm pill-btn" onclick={openNewCategoryModal}>
					+ Bereich
				</button>
			{/if}

			<a href="/einstellungen" class="header-icon-btn" aria-label="Einstellungen" title="Einstellungen">
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<circle cx="12" cy="12" r="3" />
					<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
				</svg>
			</a>
		</div>
	</header>

	{#if activeView === 'tasks'}
		{@const hasTasksToShow = categoriesWithTasks.some((c) => c.tasks.length > 0) || unassignedCategoryTasks.length > 0}
		<!-- Filterleiste & Smart Cards (Konzepte 1, 3, 4) -->
		<TaskFilters
			currentUserId={data.user.id}
			members={data.members}
			categories={filterCategories}
			bind:dueFilter
			bind:assigneeFilter
			bind:categoryFilter
			{counts}
			{allCollapsed}
			onchange={(f) => {
				if (f.category) {
					setCategoryFilter(f.category);
				}
			}}
			onjump={jumpToCategory}
			ontogglecollapseall={toggleCollapseAll}
			onnewcategory={openNewCategoryModal}
			onmanagecategories={() => setView('categories')}
		/>

		<!-- Leer-Zustände -->
		{#if activeTasks.length === 0}
			<div class="empty-hero">
				<div class="empty-icon">✨</div>
				<p class="big">Alles erledigt!</p>
				<p class="muted small">
					Aktuell stehen keine Aufgaben im Haushalt an. Tippe unten ein, was zu tun ist.
				</p>
			</div>
		{:else if !hasTasksToShow}
			<div class="empty-state-card">
				<p class="big">Keine Aufgaben gefunden</p>
				<p class="muted small">Für die gewählten Filter gibt es aktuell keine offenen Aufgaben.</p>
				<button
					type="button"
					class="primary sm pill-btn"
					onclick={() => {
						dueFilter = 'all';
						assigneeFilter = 'all';
						setCategoryFilter('all');
					}}
				>
					Filter zurücksetzen
				</button>
			</div>
		{/if}

		<!-- Nach Bereichen gruppierte Aufgabenliste (aufklappbare Akkordeons) -->
		<div class="groups-container">
			{#each categoriesWithTasks as item (item.category.id)}
				{@const isCollapsed = Boolean(collapsedCategories[item.category.id])}
				{#if item.tasks.length > 0}
					<section id="cat-group-{item.category.id}" class="group" class:collapsed={isCollapsed}>
						<button
							type="button"
							class="group-header group-toggle"
							onclick={() => toggleCategory(item.category.id)}
							aria-expanded={!isCollapsed}
						>
							<div class="group-title">
								<span class="group-icon-bubble">
									<TaskIcon name={item.category.icon} size={15} />
								</span>
								<span class="group-name">{item.category.name}</span>
								<span class="group-count">{item.tasks.length}</span>
								{#if item.dueCount > 0}
									<span class="group-due-badge" title="{item.dueCount} fällig">
										⚠️ {item.dueCount}
									</span>
								{/if}
							</div>
							<span class="group-chevron" aria-hidden="true">{isCollapsed ? '▾' : '▴'}</span>
						</button>

						{#if !isCollapsed}
							<ul class="task-items-list">
								{#each item.tasks as task (task.id)}
									<TaskCard
										{task}
										category={item.category}
										assignedName={data.members.find((m) => m.id === task.assignedTo)?.name}
										oncomplete={handleTaskComplete}
										onedit={(t) => openEditTaskModal(t)}
										ondelete={(t) => handleDeleteTask(t.id)}
									/>
								{/each}
							</ul>
						{/if}
					</section>
				{/if}
			{/each}

			{#if unassignedCategoryTasks.length > 0}
				{@const isCollapsedUnassigned = Boolean(collapsedCategories['unassigned'])}
				{@const unassignedDueCount = unassignedCategoryTasks.filter((t) => {
					const st = t.dueStatus || computeDueStatus(t.dueDate);
					return st === 'overdue' || st === 'today';
				}).length}
				<section id="cat-group-unassigned" class="group" class:collapsed={isCollapsedUnassigned}>
					<button
						type="button"
						class="group-header group-toggle"
						onclick={() => toggleCategory('unassigned')}
						aria-expanded={!isCollapsedUnassigned}
					>
						<div class="group-title">
							<span class="group-icon-bubble">
								<TaskIcon name="check-square" size={15} />
							</span>
							<span class="group-name">Weitere Aufgaben</span>
							<span class="group-count">{unassignedCategoryTasks.length}</span>
							{#if unassignedDueCount > 0}
								<span class="group-due-badge" title="{unassignedDueCount} fällig">
									⚠️ {unassignedDueCount}
								</span>
							{/if}
						</div>
						<span class="group-chevron" aria-hidden="true">{isCollapsedUnassigned ? '▾' : '▴'}</span>
					</button>

					{#if !isCollapsedUnassigned}
						<ul class="task-items-list">
							{#each unassignedCategoryTasks as task (task.id)}
								<TaskCard
									{task}
									assignedName={data.members.find((m) => m.id === task.assignedTo)?.name}
									oncomplete={handleTaskComplete}
									onedit={(t) => openEditTaskModal(t)}
									ondelete={(t) => handleDeleteTask(t.id)}
								/>
							{/each}
						</ul>
					{/if}
				</section>
			{/if}
		</div>

		<!-- Erledigte Aufgaben (aufklappbar wie "Im Wagen" beim Einkauf, gefiltert nach Bereich) -->
		<CompletedSection
			tasks={filteredCompletedTasks}
			categories={taskStore.categories}
			onreactivate={async (t) => {
				await taskStore.reactivateTask(t);
				showToast(`„${t.title || (t as any).taskTitle || 'Aufgabe'}“ wiederhergestellt`);
			}}
		/>
	{:else}
		<!-- Bereiche-Verwaltung (View 2) -->
		<div class="categories-view">
			<ul class="clean-list">
				{#each taskStore.categories as cat (cat.id)}
					{@const count = activeTasks.filter((t) => t.categoryId === cat.id).length}
					<li class="category-list-row">
						<button
							type="button"
							class="cat-main-btn"
							onclick={() => openEditCategoryModal(cat)}
							title="Bereich bearbeiten"
						>
							<span class="cat-dot">
								<TaskIcon name={cat.icon} size={18} />
							</span>
							<div class="cat-info">
								<strong class="item-title">{cat.name}</strong>
								<span class="muted small">{count} {count === 1 ? 'offene Aufgabe' : 'offene Aufgaben'}</span>
							</div>
						</button>

						<button
							type="button"
							class="more"
							onclick={() => openEditCategoryModal(cat)}
							aria-label={`Bereich „${cat.name}“ bearbeiten`}
						>
							<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
								<circle cx="12" cy="12" r="1.5" />
								<circle cx="19" cy="12" r="1.5" />
								<circle cx="5" cy="12" r="1.5" />
							</svg>
						</button>
					</li>
				{/each}
			</ul>

			<div class="add-cat-bottom">
				<button type="button" class="btn-add-category" onclick={openNewCategoryModal}>
					<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
						<line x1="12" y1="5" x2="12" y2="19" />
						<line x1="5" y1="12" x2="19" y2="12" />
					</svg>
					<span>Neuen Bereich hinzufügen</span>
				</button>
			</div>
		</div>
	{/if}
</main>

<!-- Task FAB (+ Aufgabe), vertikal gestapelt direkt über dem KI-Assistent FAB -->
{#if activeView === 'tasks'}
	<button
		type="button"
		class="task-fab"
		onclick={() => openNewTaskModal()}
		title="Neue Aufgabe erstellen"
		aria-label="Neue Aufgabe erstellen"
	>
		<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
			<line x1="12" y1="5" x2="12" y2="19" />
			<line x1="5" y1="12" x2="19" y2="12" />
		</svg>
	</button>
{/if}

<!-- Modals -->
<TaskModal
	open={isTaskModalOpen}
	task={editingTask}
	categories={taskStore.categories}
	members={data.members}
	{defaultCategoryId}
	onclose={() => (isTaskModalOpen = false)}
	onsave={handleSaveTask}
	ondelete={handleDeleteTask}
/>

<CategoryModal
	open={isCategoryModalOpen}
	category={editingCategory}
	otherCategories={taskStore.categories.filter((c) => c.id !== editingCategory?.id)}
	taskCount={editingCategory ? activeTasks.filter((t) => t.categoryId === editingCategory?.id).length : 0}
	onclose={() => (isCategoryModalOpen = false)}
	onsave={handleSaveCategory}
	ondelete={handleDeleteCategory}
/>

<!-- Toast Benachrichtigung -->
{#if toast}
	<div class="toast" role="status">
		<span>{toast.text}</span>
		{#if toast.undo}
			<button
				onclick={() => {
					toast?.undo?.();
					toast = null;
				}}>Rückgängig</button
			>
		{/if}
	</div>
{/if}

<!-- Bottom Navigation -->
<AppTabs tasksDueCount={counts.due} />

<style>
	main.list-page {
		padding-bottom: calc(var(--bottom-nav-h) + env(safe-area-inset-bottom) + 8rem);
	}

	.group-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.25rem 0.35rem 0.35rem;
		width: 100%;
		background: transparent;
		border: none;
		cursor: pointer;
		font-family: inherit;
		text-align: left;
		border-radius: var(--radius-sm);
		transition: background 0.15s;
	}

	.group-header:hover {
		background: var(--surface-subtle);
	}

	.group-title {
		font-size: 0.74rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--muted);
		margin: 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		flex-wrap: wrap;
	}

	.group-name {
		white-space: nowrap;
	}

	.group-icon-bubble {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: var(--accent);
	}

	.group-count {
		font-size: 0.72rem;
		font-weight: 600;
		background: var(--surface-subtle);
		padding: 0.05rem 0.38rem;
		border-radius: 999px;
		color: var(--muted);
	}

	.group-due-badge {
		font-size: 0.68rem;
		font-weight: 700;
		background: var(--danger-soft);
		color: var(--danger);
		border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
		padding: 0.05rem 0.38rem;
		border-radius: 999px;
		letter-spacing: normal;
		text-transform: none;
	}

	.group-chevron {
		font-size: 0.82rem;
		color: var(--muted);
		margin-left: auto;
		padding-left: 0.5rem;
		font-weight: 700;
	}

	.group.collapsed {
		opacity: 0.92;
	}



	.task-items-list {
		list-style: none;
		margin: 0;
		padding: 0;
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		overflow: hidden;
		box-shadow: var(--shadow-sm);
	}

	/* Bereiche Ansicht */
	.categories-view {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
		margin-top: 0.4rem;
	}

	.category-list-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-right: 0.4rem;
	}

	.cat-main-btn {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		border: none;
		background: transparent;
		padding: 0.7rem 0.85rem;
		text-align: left;
		cursor: pointer;
		font-family: inherit;
	}

	.cat-dot {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		border-radius: 10px;
		background: var(--surface-subtle);
		color: var(--accent);
		flex: none;
	}

	.cat-info {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		min-width: 0;
	}

	.item-title {
		font-size: 0.98rem;
		font-weight: 600;
		color: var(--text);
	}

	.add-cat-bottom {
		margin-top: 0.5rem;
	}

	.btn-add-category {
		width: 100%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		padding: 0.75rem 1rem;
		border-radius: var(--radius);
		border: 1.5px dashed var(--line);
		background: var(--card);
		color: var(--muted);
		font-weight: 600;
		font-size: 0.88rem;
		cursor: pointer;
		transition: all 0.15s ease;
		font-family: inherit;
	}

	.btn-add-category:hover {
		color: var(--accent);
		border-color: var(--accent);
		background: var(--accent-soft);
	}



	.header-back-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--line);
		background: var(--card);
		color: var(--text);
		cursor: pointer;
		transition: all 0.15s ease;
		margin-right: 0.35rem;
		flex-shrink: 0;
	}

	.header-back-btn:hover {
		border-color: var(--accent);
		color: var(--accent);
	}

	@keyframes highlightPulse {
		0% {
			background: color-mix(in srgb, var(--accent) 18%, transparent);
			box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 18%, transparent);
		}
		100% {
			background: transparent;
			box-shadow: 0 0 0 0 transparent;
		}
	}

	:global(.group.highlight-pulse) {
		animation: highlightPulse 1.4s ease-out;
		border-radius: var(--radius);
	}

	/* Task FAB (+ Button), vertikal über dem KI-Assistent FAB gestapelt */
	.task-fab {
		position: fixed;
		right: 1rem;
		bottom: calc(var(--bottom-nav-h) + env(safe-area-inset-bottom) + 0.9rem + 48px + 0.65rem);
		width: 48px;
		height: 48px;
		border-radius: 50%;
		border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
		background: var(--accent);
		color: #ffffff;
		box-shadow: 0 4px 16px color-mix(in srgb, var(--accent) 40%, transparent), var(--shadow-md);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 40;
		cursor: pointer;
		padding: 0;
		transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s, background 0.2s;
	}

	@media (min-width: 641px) {
		.task-fab {
			right: 1.5rem;
			bottom: calc(1.5rem + 56px + 0.75rem);
			width: 56px;
			height: 56px;
		}
	}

	.task-fab:hover {
		transform: scale(1.06);
		background: color-mix(in srgb, var(--accent) 88%, #000);
	}

	.task-fab:active {
		transform: scale(0.94);
	}
</style>
