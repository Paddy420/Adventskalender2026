import type { Task, TaskCategory } from '#lib/types.ts';

function uuid(): string {
	return typeof crypto !== 'undefined' && crypto.randomUUID
		? crypto.randomUUID()
		: 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
				const r = (Math.random() * 16) | 0;
				return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
			});
}

export interface UndoToastState {
	show: boolean;
	message: string;
	taskId: string;
	originalTask?: Task;
}

export class TaskStore {
	tasks = $state<Task[]>([]);
	categories = $state<TaskCategory[]>([]);
	completedTasks = $state<Task[]>([]);
	loading = $state(false);
	error = $state<string | null>(null);
	undoToast = $state<UndoToastState | null>(null);

	#es: EventSource | null = null;
	#undoTimer: ReturnType<typeof setTimeout> | null = null;
	#started = false;

	constructor() {}

	start() {
		if (this.#started) return;
		this.#started = true;
		void this.refresh();
		this.#setupSSE();

		if (typeof window !== 'undefined') {
			window.addEventListener('online', this.#onOnline);
			document.addEventListener('visibilitychange', this.#onVisible);
		}
	}

	stop() {
		this.#started = false;
		if (this.#undoTimer) clearTimeout(this.#undoTimer);
		this.#es?.close();
		this.#es = null;

		if (typeof window !== 'undefined') {
			window.removeEventListener('online', this.#onOnline);
			document.removeEventListener('visibilitychange', this.#onVisible);
		}
	}

	#onOnline = () => {
		this.#setupSSE();
		void this.refresh();
	};

	#onVisible = () => {
		if (document.visibilityState === 'visible') {
			if (!this.#es || this.#es.readyState === EventSource.CLOSED) {
				this.#setupSSE();
			}
			void this.refresh();
		}
	};

	#setupSSE() {
		if (typeof window === 'undefined') return;
		this.#es?.close();
		try {
			const es = new EventSource('/api/events');
			this.#es = es;

			const onUpdate = () => {
				void this.refresh();
			};

			es.addEventListener('tasks:updated', onUpdate);
			es.addEventListener('task:updated', onUpdate);
			es.addEventListener('changed', onUpdate);
			es.onerror = () => {
				// EventSource reconnects automatically
			};
		} catch {
			/* ignore SSE initialization errors */
		}
	}

	async refresh(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const res = await fetch('/api/tasks?completed=true');
			if (!res.ok) {
				if (res.status === 404) return;
				throw new Error(`Fehler beim Laden (${res.status})`);
			}
			const data = await res.json();
			if (data.categories) {
				this.categories = data.categories;
			}
			if (data.tasks) {
				this.tasks = data.tasks.filter((t: Task) => !t.isCompleted && !t.deleted);
			}
			if (data.completed) {
				this.completedTasks = data.completed;
			} else if (data.tasks) {
				this.completedTasks = data.tasks.filter((t: Task) => t.isCompleted && !t.deleted);
			}
		} catch (err) {
			this.error = err instanceof Error ? err.message : 'Fehler beim Abrufen der Aufgaben';
		} finally {
			this.loading = false;
		}
	}

	// -------------------------------------------------------------
	// Aufgaben Actions (mit Optimistic Updates)
	// -------------------------------------------------------------

	async completeTask(taskOrId: Task | string): Promise<void> {
		const taskId = typeof taskOrId === 'string' ? taskOrId : taskOrId.id;
		const taskIndex = this.tasks.findIndex((t) => t.id === taskId);
		if (taskIndex === -1) return;

		const originalTask = { ...this.tasks[taskIndex] };
		const now = Date.now();

		// Optimistic Update
		const completedTask: Task = {
			...originalTask,
			isCompleted: true,
			completedAt: now
		};

		this.tasks.splice(taskIndex, 1);
		this.completedTasks.unshift(completedTask);

		this.showUndo(completedTask);

		try {
			const res = await fetch(`/api/tasks/${taskId}/complete`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ completedAt: now })
			});
			if (res.ok) {
				const data = await res.json();
				if (data.task) {
					// Falls sich die Aufgabe wiederholt, hat der Server evtl. eine Folgeaufgabe in active tasks angelegt
					void this.refresh();
				}
			}
		} catch {
			/* keep optimistic update */
		}
	}

	async reactivateTask(taskOrId: Task | string): Promise<void> {
		const targetId = typeof taskOrId === 'string' ? taskOrId : ((taskOrId as any).taskId || taskOrId.id);
		const compIndex = this.completedTasks.findIndex(
			(t) => t.id === targetId || (t as any).taskId === targetId || (t as any).completionId === targetId
		);

		let actualTaskId = targetId;
		if (compIndex !== -1) {
			const original = { ...this.completedTasks[compIndex] };
			actualTaskId = (original as any).taskId || original.id || targetId;

			// Optimistic Update
			const restoredTask: Task = {
				...original,
				id: actualTaskId,
				title: original.title || (original as any).taskTitle || '',
				isCompleted: false,
				completedAt: null,
				completedBy: null
			};

			this.completedTasks.splice(compIndex, 1);

			const existingIndex = this.tasks.findIndex((t) => t.id === actualTaskId);
			if (existingIndex >= 0) {
				this.tasks[existingIndex] = { ...this.tasks[existingIndex], isCompleted: false };
			} else {
				this.tasks.unshift(restoredTask);
			}
		}

		// Dismiss undo toast if it was for this task
		if (this.undoToast?.taskId === actualTaskId || this.undoToast?.taskId === targetId) {
			this.dismissUndo();
		}

		try {
			const res = await fetch(`/api/tasks/${actualTaskId}/undo`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' }
			});
			if (!res.ok) {
				throw new Error(`Undo fehlgeschlagen (${res.status})`);
			}
			void this.refresh();
		} catch {
			/* reload on error or keep state in sync */
			void this.refresh();
		}
	}

	async saveTask(data: Partial<Task> & { title: string; categoryId: string }): Promise<Task> {
		const isEdit = Boolean(data.id);
		const id = data.id || uuid();
		const now = Date.now();

		const optimisticTask: Task = {
			householdId: '',
			notes: '',
			assignedTo: null,
			dueDate: null,
			recurrenceType: 'once',
			recurrenceInterval: null,
			recurrenceUnit: null,
			seasonalMonth: null,
			seasonalDay: null,
			isCompleted: false,
			completedAt: null,
			completedBy: null,
			deleted: false,
			createdBy: null,
			createdAt: now,
			updatedAt: now,
			...data,
			id
		};

		if (isEdit) {
			const idx = this.tasks.findIndex((t) => t.id === id);
			if (idx !== -1) {
				this.tasks[idx] = { ...this.tasks[idx], ...optimisticTask };
			}
		} else {
			this.tasks.unshift(optimisticTask);
		}

		try {
			const res = await fetch(isEdit ? `/api/tasks/${id}` : '/api/tasks', {
				method: isEdit ? 'PATCH' : 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(isEdit ? data : { ...data, id })
			});
			if (res.ok) {
				const saved = await res.json();
				if (saved && saved.task) {
					const idx = this.tasks.findIndex((t) => t.id === id);
					if (idx !== -1) {
						this.tasks[idx] = saved.task;
					}
					return saved.task;
				}
			}
		} catch {
			/* keep optimistic update */
		}

		return optimisticTask;
	}

	async deleteTask(taskId: string): Promise<void> {
		// Optimistic removal
		this.tasks = this.tasks.filter((t) => t.id !== taskId);
		this.completedTasks = this.completedTasks.filter((t) => t.id !== taskId);

		try {
			await fetch(`/api/tasks/${taskId}`, {
				method: 'DELETE'
			});
		} catch {
			/* ignore */
		}
	}

	// -------------------------------------------------------------
	// Bereiche / Kategorien Actions
	// -------------------------------------------------------------

	async saveCategory(data: { id?: string; name: string; icon: string }): Promise<TaskCategory> {
		const isEdit = Boolean(data.id);
		const id = data.id || uuid();
		const now = Date.now();

		const optimisticCategory: TaskCategory = {
			id,
			householdId: '',
			name: data.name,
			icon: data.icon,
			sortOrder: this.categories.length,
			createdAt: now
		};

		if (isEdit) {
			const idx = this.categories.findIndex((c) => c.id === id);
			if (idx !== -1) {
				this.categories[idx] = { ...this.categories[idx], name: data.name, icon: data.icon };
			}
		} else {
			this.categories.push(optimisticCategory);
		}

		try {
			const res = await fetch('/api/tasks/categories', {
				method: isEdit ? 'PATCH' : 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(data)
			});
			if (res.ok) {
				const saved = await res.json();
				if (saved && saved.category) {
					const idx = this.categories.findIndex((c) => c.id === id);
					if (idx !== -1) {
						this.categories[idx] = saved.category;
					}
					return saved.category;
				}
			}
		} catch {
			/* keep optimistic */
		}

		return optimisticCategory;
	}

	async deleteCategory(categoryId: string, targetCategoryId?: string): Promise<void> {
		// Optimistic removal
		this.categories = this.categories.filter((c) => c.id !== categoryId);

		// Verschiebe Aufgaben in den Zielbereich
		if (targetCategoryId) {
			this.tasks = this.tasks.map((t) =>
				t.categoryId === categoryId ? { ...t, categoryId: targetCategoryId } : t
			);
			this.completedTasks = this.completedTasks.map((t) =>
				t.categoryId === categoryId ? { ...t, categoryId: targetCategoryId } : t
			);
		}

		try {
			await fetch('/api/tasks/categories', {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ id: categoryId, targetCategoryId })
			});
		} catch {
			/* ignore */
		}
	}

	// -------------------------------------------------------------
	// Undo-Toast Management
	// -------------------------------------------------------------

	showUndo(task: Task) {
		if (this.#undoTimer) {
			clearTimeout(this.#undoTimer);
		}

		this.undoToast = {
			show: true,
			message: `Aufgabe „${task.title}“ erledigt.`,
			taskId: task.id,
			originalTask: task
		};

		this.#undoTimer = setTimeout(() => {
			this.dismissUndo();
		}, 6000);
	}

	undoLast() {
		if (!this.undoToast) return;
		const taskId = this.undoToast.taskId;
		this.dismissUndo();
		void this.reactivateTask(taskId);
	}

	dismissUndo() {
		if (this.#undoTimer) {
			clearTimeout(this.#undoTimer);
			this.#undoTimer = null;
		}
		this.undoToast = null;
	}
}

export const taskStore = new TaskStore();
