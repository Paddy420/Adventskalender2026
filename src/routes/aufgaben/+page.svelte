<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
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
		TaskQuickInput,
		computeDueStatus
	} from '#lib/client/tasks/index.ts';

	let { data }: PageProps = $props();

	// Ansicht: 'tasks' (Aufgabenliste) oder 'categories' (Bereiche verwalten)
	let activeView = $state<'tasks' | 'categories'>('tasks');

	// Filter-Zustand
	let dueFilter = $state<'all' | 'due' | 'week'>('all');
	let assigneeFilter = $state<string>('all');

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

		for (const t of activeTasks) {
			all++;
			const st = t.dueStatus || computeDueStatus(t.dueDate);
			if (st === 'overdue' || st === 'today') {
				due++;
				week++;
			} else if (st === 'this_week') {
				week++;
			}
		}

		return { all, due, week };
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

	// Gruppierung nach Kategorien/Bereichen
	const categoriesWithTasks = $derived.by(() => {
		const cats = [...taskStore.categories].sort((a, b) => a.sortOrder - b.sortOrder);

		return cats.map((cat) => {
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

			return {
				category: cat,
				tasks: catTasks,
				totalCount: allTasksInCat.length
			};
		});
	});

	// Aufgaben ohne gültige Kategorie
	const unassignedCategoryTasks = $derived.by(() => {
		const catIds = new Set(taskStore.categories.map((c) => c.id));
		return filteredTasks
			.filter((t) => !catIds.has(t.categoryId))
			.sort((a, b) => urgencyRank(a) - urgencyRank(b));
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
		await taskStore.deleteTask(taskId);
		isTaskModalOpen = false;
		showToast(`„${title}“ gelöscht`);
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
			<h1>{activeView === 'tasks' ? 'Aufgaben' : 'Bereiche'}</h1>
			{#if counts.due > 0}
				<span class="sync-pill off" title="{counts.due} fällig">
					<span class="sync-dot"></span>
					{counts.due} fällig
				</span>
			{/if}
		</div>

		<div class="header-actions">
			{#if activeView === 'tasks'}
				<button type="button" class="primary sm pill-btn" onclick={() => openNewTaskModal()}>
					+ Aufgabe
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

	<!-- Claude-Style Segmented Pill Menu (wie Einkauf & Wochenplan) -->
	<div class="view-pill-bar">
		<div class="pill-nav" role="tablist" aria-label="Ansicht">
			<button
				type="button"
				role="tab"
				class="pill-nav-btn"
				class:active={activeView === 'tasks'}
				aria-selected={activeView === 'tasks'}
				onclick={() => setView('tasks')}
			>
				<span>Aufgaben</span>
				{#if counts.due > 0}
					<span class="pill-badge due">{counts.due}</span>
				{:else if activeTasks.length > 0}
					<span class="pill-badge">{activeTasks.length}</span>
				{/if}
			</button>
			<button
				type="button"
				role="tab"
				class="pill-nav-btn"
				class:active={activeView === 'categories'}
				aria-selected={activeView === 'categories'}
				onclick={() => setView('categories')}
			>
				<span>Bereiche</span>
				{#if taskStore.categories.length > 0}
					<span class="pill-badge">{taskStore.categories.length}</span>
				{/if}
			</button>
		</div>
	</div>

	{#if activeView === 'tasks'}
		<!-- Filterleiste (Fälligkeit & Personen) -->
		<TaskFilters
			currentUserId={data.user.id}
			members={data.members}
			bind:dueFilter
			bind:assigneeFilter
			{counts}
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
		{:else if filteredTasks.length === 0}
			<div class="empty-state-card">
				<p class="big">Keine Aufgaben gefunden</p>
				<p class="muted small">Für die gewählten Filter gibt es aktuell keine offenen Aufgaben.</p>
				<button
					type="button"
					class="primary sm pill-btn"
					onclick={() => {
						dueFilter = 'all';
						assigneeFilter = 'all';
					}}
				>
					Filter zurücksetzen
				</button>
			</div>
		{/if}

		<!-- Nach Bereichen gruppierte Aufgabenliste -->
		<div class="groups-container">
			{#each categoriesWithTasks as item (item.category.id)}
				{#if item.tasks.length > 0}
					<section class="group">
						<div class="group-header">
							<h2>
								<span class="group-icon-bubble">
									<TaskIcon name={item.category.icon} size={15} />
								</span>
								<span>{item.category.name}</span>
								<span class="group-count">{item.tasks.length}</span>
							</h2>
							<button
								type="button"
								class="group-add-btn"
								onclick={() => openNewTaskModal(item.category.id)}
								title="Aufgabe in „{item.category.name}“ hinzufügen"
								aria-label="Aufgabe hinzufügen"
							>
								+
							</button>
						</div>

						<ul class="task-items-list">
							{#each item.tasks as task (task.id)}
								<TaskCard
									{task}
									category={item.category}
									assignedName={data.members.find((m) => m.id === task.assignedTo)?.name}
									oncomplete={handleTaskComplete}
									onedit={(t) => openEditTaskModal(t)}
								/>
							{/each}
						</ul>
					</section>
				{/if}
			{/each}

			{#if unassignedCategoryTasks.length > 0}
				<section class="group">
					<div class="group-header">
						<h2>
							<span class="group-icon-bubble">
								<TaskIcon name="check-square" size={15} />
							</span>
							<span>Weitere Aufgaben</span>
							<span class="group-count">{unassignedCategoryTasks.length}</span>
						</h2>
					</div>

					<ul class="task-items-list">
						{#each unassignedCategoryTasks as task (task.id)}
							<TaskCard
								{task}
								assignedName={data.members.find((m) => m.id === task.assignedTo)?.name}
								oncomplete={handleTaskComplete}
								onedit={(t) => openEditTaskModal(t)}
							/>
						{/each}
					</ul>
				</section>
			{/if}
		</div>

		<!-- Erledigte Aufgaben (aufklappbar wie "Im Wagen" beim Einkauf) -->
		<CompletedSection
			tasks={taskStore.completedTasks}
			categories={taskStore.categories}
			onreactivate={async (t) => {
				await taskStore.reactivateTask(t.id);
				showToast(`„${t.title}“ wiederhergestellt`);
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

<!-- Sticky Floating Composer (wie in Einkaufsliste) -->
{#if activeView === 'tasks'}
	<TaskQuickInput
		categories={taskStore.categories}
		members={data.members}
		onTaskCreated={(task) => {
			taskStore.tasks.unshift(task);
		}}
		onShowToast={(msg) => showToast(msg)}
	/>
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
	.group-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.1rem 0.2rem 0.35rem;
	}

	.group-header h2 {
		font-size: 0.74rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--muted);
		margin: 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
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

	.group-add-btn {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 1px solid var(--line);
		background: var(--card);
		color: var(--muted);
		display: grid;
		place-items: center;
		padding: 0;
		cursor: pointer;
		font-size: 1.05rem;
		line-height: 1;
		transition: all 0.15s ease;
		box-shadow: var(--shadow-sm);
	}

	.group-add-btn:hover {
		color: var(--accent);
		border-color: var(--accent);
		background: var(--accent-soft);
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

	.pill-badge.due {
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 700;
	}
</style>
