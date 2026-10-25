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
		UndoToast,
		computeDueStatus
	} from '#lib/client/tasks/index.ts';

	let { data }: PageProps = $props();

	// Filter-Zustand
	let dueFilter = $state<'all' | 'due' | 'week'>('all');
	let assigneeFilter = $state<string>('all');

	// Modals
	let isTaskModalOpen = $state(false);
	let editingTask = $state<Task | null>(null);
	let defaultCategoryId = $state<string | undefined>(undefined);

	let isCategoryModalOpen = $state(false);
	let editingCategory = $state<TaskCategory | null>(null);

	// Synchronisiere Server-Daten in den Client-Store
	onMount(() => {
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

	// Fälligkeits-Zähler
	const activeTasks = $derived(taskStore.tasks.filter((t) => !t.isCompleted && !t.deleted));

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

	// Filterung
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

	// Sortierreihenfolge nach Dringlichkeit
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

	// Gruppierung nach Kategorien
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
	}

	async function handleDeleteTask(taskId: string) {
		await taskStore.deleteTask(taskId);
		isTaskModalOpen = false;
	}

	async function handleSaveCategory(catData: { id?: string; name: string; icon: string }) {
		await taskStore.saveCategory(catData);
		isCategoryModalOpen = false;
	}

	async function handleDeleteCategory(categoryId: string, targetCategoryId?: string) {
		await taskStore.deleteCategory(categoryId, targetCategoryId);
		isCategoryModalOpen = false;
	}
</script>

<svelte:head>
	<title>Aufgaben – Haushaltsplaner</title>
</svelte:head>

<div class="tasks-page">
	<header class="page-header">
		<div class="header-top">
			<div class="header-title-row">
				<h1>Aufgaben</h1>
				{#if counts.due > 0}
					<span class="badge-due" title="{counts.due} fällig">{counts.due} fällig</span>
				{/if}
			</div>

			<div class="header-actions">
				<button
					type="button"
					class="btn-primary"
					onclick={() => openNewTaskModal()}
					title="Neue Aufgabe anlegen"
				>
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="18" height="18">
						<line x1="12" y1="5" x2="12" y2="19" />
						<line x1="5" y1="12" x2="19" y2="12" />
					</svg>
					<span>Aufgabe</span>
				</button>
			</div>
		</div>

		<!-- Schnelleingabe mit Spracheingabe / KI-Parsing -->
		<TaskQuickInput
			categories={taskStore.categories}
			members={data.members}
			onTaskCreated={(task) => {
				taskStore.tasks.unshift(task);
			}}
			onOpenModal={() => openNewTaskModal()}
		/>

		<!-- Filterleiste (Dringlichkeit & Haushaltsmitglieder) -->
		<TaskFilters
			currentUserId={data.user.id}
			members={data.members}
			bind:dueFilter
			bind:assigneeFilter
			{counts}
		/>
	</header>

	<main class="tasks-content">
		<!-- Kategorien-Liste (Standard-Ansicht nach Bereichen gruppiert) -->
		{#each categoriesWithTasks as item (item.category.id)}
			{#if item.tasks.length > 0 || (dueFilter === 'all' && assigneeFilter === 'all')}
				<section class="category-section" aria-labelledby="cat-heading-{item.category.id}">
					<div class="category-header">
						<div class="category-title-group">
							<span class="category-icon-bubble">
								<TaskIcon name={item.category.icon} size={18} />
							</span>
							<h2 id="cat-heading-{item.category.id}" class="category-name">
								{item.category.name}
							</h2>
							<span class="category-count">{item.tasks.length}</span>
						</div>

						<div class="category-actions">
							<button
								type="button"
								class="cat-action-btn"
								title="Aufgabe in „{item.category.name}“ hinzufügen"
								onclick={() => openNewTaskModal(item.category.id)}
								aria-label="Aufgabe hinzufügen"
							>
								<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="16" height="16">
									<line x1="12" y1="5" x2="12" y2="19" />
									<line x1="5" y1="12" x2="19" y2="12" />
								</svg>
							</button>

							<button
								type="button"
								class="cat-action-btn"
								title="Bereich „{item.category.name}“ bearbeiten"
								onclick={() => openEditCategoryModal(item.category)}
								aria-label="Bereich bearbeiten"
							>
								<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15">
									<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
									<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
								</svg>
							</button>
						</div>
					</div>

					<div class="category-tasks-list">
						{#if item.tasks.length === 0}
							<div class="empty-category-hint">
								Keine Aufgaben in diesem Bereich
							</div>
						{:else}
							{#each item.tasks as task (task.id)}
								<TaskCard
									{task}
									category={item.category}
									assignedName={data.members.find((m) => m.id === task.assignedTo)?.name}
									oncomplete={(t) => taskStore.completeTask(t)}
									onedit={(t) => openEditTaskModal(t)}
								/>
							{/each}
						{/if}
					</div>
				</section>
			{/if}
		{/each}

		<!-- Falls Aufgaben existieren, deren Kategorie gelöscht wurde -->
		{#if unassignedCategoryTasks.length > 0}
			<section class="category-section" aria-label="Weitere Aufgaben">
				<div class="category-header">
					<div class="category-title-group">
						<span class="category-icon-bubble">
							<TaskIcon name="check-square" size={18} />
						</span>
						<h2 class="category-name">Weitere Aufgaben</h2>
						<span class="category-count">{unassignedCategoryTasks.length}</span>
					</div>
				</div>

				<div class="category-tasks-list">
					{#each unassignedCategoryTasks as task (task.id)}
						<TaskCard
							{task}
							assignedName={data.members.find((m) => m.id === task.assignedTo)?.name}
							oncomplete={(t) => taskStore.completeTask(t)}
							onedit={(t) => openEditTaskModal(t)}
						/>
					{/each}
				</div>
			</section>
		{/if}

		<!-- Leer-Zustand, wenn Filter aktiv und keine Treffer -->
		{#if filteredTasks.length === 0 && activeTasks.length > 0}
			<div class="empty-filter-state">
				<p>Keine Aufgaben für die gewählten Filter gefunden.</p>
				<button
					type="button"
					class="btn-reset-filter"
					onclick={() => {
						dueFilter = 'all';
						assigneeFilter = 'all';
					}}
				>
					Filter zurücksetzen
				</button>
			</div>
		{/if}

		<!-- Bereich hinzufügen Button -->
		<div class="add-category-wrapper">
			<button
				type="button"
				class="btn-add-category"
				onclick={openNewCategoryModal}
			>
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
					<line x1="12" y1="5" x2="12" y2="19" />
					<line x1="5" y1="12" x2="19" y2="12" />
				</svg>
				<span>Neuen Bereich hinzufügen</span>
			</button>
		</div>

		<!-- Aufklappbare Erledigt-Historie -->
		<CompletedSection
			tasks={taskStore.completedTasks}
			categories={taskStore.categories}
			onreactivate={(t) => taskStore.reactivateTask(t.id)}
		/>
	</main>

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

	<!-- Toast zum schnellen Rückgängigmachen nach Abhaken -->
	<UndoToast store={taskStore} />

	<!-- Bottom Navigation -->
	<AppTabs tasksDueCount={counts.due} />
</div>

<style>
	.tasks-page {
		max-width: 680px;
		margin: 0 auto;
		padding: 16px 16px 90px;
		min-height: 100vh;
	}

	.page-header {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-bottom: 20px;
	}

	.header-top {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}

	.header-title-row {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	h1 {
		font-size: 1.6rem;
		font-weight: 700;
		color: var(--color-text, #0f172a);
		margin: 0;
	}

	.badge-due {
		background: #fee2e2;
		color: #ef4444;
		font-size: 0.75rem;
		font-weight: 700;
		padding: 3px 8px;
		border-radius: 9999px;
	}

	.btn-primary {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		background: var(--color-primary, #3b82f6);
		color: #ffffff;
		border: none;
		border-radius: 10px;
		padding: 8px 14px;
		font-size: 0.9rem;
		font-weight: 600;
		cursor: pointer;
		box-shadow: 0 1px 3px rgba(59, 130, 246, 0.3);
		transition: background 0.15s ease;
	}

	.btn-primary:hover {
		opacity: 0.95;
	}

	.tasks-content {
		display: flex;
		flex-direction: column;
		gap: 22px;
	}

	.category-section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.category-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 4px 2px;
	}

	.category-title-group {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.category-icon-bubble {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 8px;
		background: var(--color-bg-secondary, #f1f5f9);
		color: var(--color-text, #1e293b);
	}

	.category-name {
		font-size: 1.05rem;
		font-weight: 700;
		color: var(--color-text, #1e293b);
		margin: 0;
	}

	.category-count {
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--color-text-muted, #64748b);
		background: var(--color-bg-secondary, #f1f5f9);
		padding: 1px 7px;
		border-radius: 9999px;
	}

	.category-actions {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.cat-action-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		border-radius: 8px;
		border: none;
		background: transparent;
		color: var(--color-text-muted, #64748b);
		cursor: pointer;
		transition: background 0.15s ease, color 0.15s ease;
	}

	.cat-action-btn:hover {
		background: var(--color-bg-secondary, #f1f5f9);
		color: var(--color-text, #1e293b);
	}

	.category-tasks-list {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.empty-category-hint {
		font-size: 0.85rem;
		color: var(--color-text-muted, #94a3b8);
		font-style: italic;
		padding: 10px 14px;
		background: var(--color-surface, #ffffff);
		border: 1px dashed var(--color-border, #e2e8f0);
		border-radius: 12px;
		text-align: center;
	}

	.empty-filter-state {
		text-align: center;
		padding: 32px 16px;
		background: var(--color-surface, #ffffff);
		border: 1px solid var(--color-border, #e2e8f0);
		border-radius: 14px;
		color: var(--color-text-muted, #64748b);
	}

	.empty-filter-state p {
		margin: 0 0 12px 0;
	}

	.btn-reset-filter {
		background: var(--color-bg-secondary, #f1f5f9);
		border: 1px solid var(--color-border, #cbd5e1);
		border-radius: 8px;
		padding: 6px 14px;
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--color-text, #1e293b);
		cursor: pointer;
	}

	.add-category-wrapper {
		margin: 6px 0;
		text-align: center;
	}

	.btn-add-category {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		background: transparent;
		border: 1.5px dashed var(--color-border, #cbd5e1);
		color: var(--color-text-muted, #64748b);
		padding: 10px 18px;
		border-radius: 12px;
		font-size: 0.9rem;
		font-weight: 600;
		cursor: pointer;
		transition: all 0.15s ease;
		width: 100%;
		justify-content: center;
	}

	.btn-add-category:hover {
		border-color: var(--color-primary, #3b82f6);
		color: var(--color-primary, #3b82f6);
		background: rgba(59, 130, 246, 0.04);
	}
</style>
