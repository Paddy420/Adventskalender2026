<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import { normalizeName } from '#lib/categories.ts';
	import AppTabs from '#lib/client/AppTabs.svelte';
	import { toast } from '#lib/client/toast.svelte.ts';
	import { getListStore, mergeQuantities, scaleQuantity, isBasicPantryItem } from '#lib/client/list.svelte.ts';
	import { dictateContinuous, dictationSupported, Recorder } from '#lib/client/voice.ts';
	import type { MealPlanEntry, Recipe } from '#lib/types.ts';

	let { data }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	const store = getListStore(data.user.id);

	let activeView = $state<'plan' | 'recipes'>('plan');

	onMount(() => {
		store.start();
		const params = new URLSearchParams(window.location.search);
		const v = params.get('view') || params.get('tab');
		if (v === 'rezepte' || v === 'recipes') {
			activeView = 'recipes';
		}
		const sortParam = params.get('sort');
		if (sortParam === 'recommended' || sortParam === 'last_cooked' || sortParam === 'frequency' || sortParam === 'newest' || sortParam === 'title') {
			sortBy = sortParam;
		}
		const orderParam = params.get('order');
		if (orderParam === 'asc' || orderParam === 'desc') {
			sortOrder = orderParam;
		}
		const unsub = store.onRemoteChange(() => {
			void reloadAll();
		});

		const handleVisibilityChange = () => {
			if (typeof document !== 'undefined' && document.visibilityState === 'visible' && viewingRecipe) {
				void requestWakeLock();
			}
		};
		if (typeof document !== 'undefined') {
			document.addEventListener('visibilitychange', handleVisibilityChange);
		}

		return () => {
			unsub();
			if (typeof document !== 'undefined') {
				document.removeEventListener('visibilitychange', handleVisibilityChange);
			}
			void releaseWakeLock();
		};
	});

	function setView(view: 'plan' | 'recipes') {
		activeView = view;
		const url = new URL(window.location.href);
		if (view === 'recipes') {
			url.searchParams.set('view', 'rezepte');
		} else {
			url.searchParams.delete('view');
			url.searchParams.delete('tab');
		}
		history.replaceState({}, '', url.pathname + url.search);
	}

	// svelte-ignore state_referenced_locally
	let entries = $state<MealPlanEntry[]>(data.entries);
	// svelte-ignore state_referenced_locally
	let startDate = $state(data.start);
	let pastDaysCount = $state(0);
	const daysCount = 10;
	// svelte-ignore state_referenced_locally
	let suggestions = $state(data.suggestions);
	let suggestionsCollapsed = $state(false);

	const visibleSuggestions = $derived.by(() => {
		const plannedRecipeIds = new Set(
			entries
				.filter((e) => !e.isSkipped && e.recipeId && e.dateStr >= startDate)
				.map((e) => e.recipeId)
		);
		return suggestions.filter((s) => !plannedRecipeIds.has(s.id));
	});
	// svelte-ignore state_referenced_locally
	let recipes = $state<Recipe[]>(data.recipes);

	function showToast(msg: string, undo?: () => void | Promise<void>) {
		toast.show(msg, undo);
	}

	// --- Wochenplan Modals & State ---
	let showEntryModal = $state(false);
	let editingEntry = $state<{
		id?: string;
		dateStr: string;
		title: string;
		recipeId: string;
		mealType: 'dinner' | 'lunch' | 'any';
		isLeftover: boolean;
		isSkipped: boolean;
		note: string;
	} | null>(null);

	// Dish / Recipe Picker Modal (inside Wochenplan entry modal)
	let showDishPicker = $state(false);
	let dishSearchQuery = $state('');
	let dishSelectedTag = $state('all');
	let dishSearchInputEl = $state<HTMLInputElement | null>(null);

	function openDishPicker(initialQuery = '') {
		dishSearchQuery = initialQuery;
		dishSelectedTag = 'all';
		showDishPicker = true;
		setTimeout(() => {
			dishSearchInputEl?.focus();
			dishSearchInputEl?.select();
		}, 60);
	}

	function closeDishPicker() {
		showDishPicker = false;
		dishSearchQuery = '';
	}

	async function selectRecipe(recipe: Recipe) {
		if (!editingEntry) return;
		const targetDate = editingEntry.dateStr;
		const h = formatDayHeader(targetDate);
		const payload = {
			...editingEntry,
			title: recipe.title,
			recipeId: recipe.id,
			isSkipped: false
		};
		closeDishPicker();
		showEntryModal = false;
		editingEntry = null;
		await saveEntryDirect(payload, `„${recipe.title}“ für ${h.label} übernommen!`);
	}

	async function selectFreitext(text: string) {
		const trimmed = text.trim();
		if (!trimmed || !editingEntry) return;
		const targetDate = editingEntry.dateStr;
		const h = formatDayHeader(targetDate);
		const payload = {
			...editingEntry,
			title: trimmed,
			recipeId: '',
			isSkipped: false
		};
		closeDishPicker();
		showEntryModal = false;
		editingEntry = null;
		await saveEntryDirect(payload, `„${trimmed}“ für ${h.label} übernommen!`);
	}

	let pendingMealPlanLink = $state<{
		id?: string;
		dateStr: string;
		title: string;
		mealType: 'dinner' | 'lunch' | 'any';
		isLeftover: boolean;
		isSkipped: boolean;
		note: string;
	} | null>(null);

	function createRecipeFromFreitext(titleStr: string) {
		const title = titleStr.trim();
		if (!title) return;
		if (editingEntry) {
			pendingMealPlanLink = { ...editingEntry, title };
		} else {
			pendingMealPlanLink = null;
		}
		closeDishPicker();
		showEntryModal = false;
		editingEntry = null;

		isNewRecipe = true;
		editingRecipe = {
			id: '',
			householdId: '',
			title,
			description: '',
			sourceUrl: '',
			servings: 4,
			prepTimeMinutes: null,
			ingredients: [{ name: '', qty: '', category: 'sonstiges' }],
			instructions: [''],
			notes: '',
			tags: [],
			lastCookedAt: null,
			cookedCount: 0,
			createdBy: null,
			createdAt: Date.now(),
			updatedAt: Date.now()
		};
	}

	function handleDishSearchKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			(e.target as HTMLInputElement)?.blur();
		} else if (e.key === 'Escape') {
			closeDishPicker();
		}
	}

	const dishPickerTags = $derived.by(() => {
		const set = new Set<string>();
		for (const r of recipes) {
			if (Array.isArray(r.tags)) {
				for (const t of r.tags) {
					if (t && t.trim()) set.add(t.trim());
				}
			}
		}
		return Array.from(set).sort((a, b) => a.localeCompare(b, 'de'));
	});

	const filteredRecipesForPicker = $derived.by(() => {
		const q = dishSearchQuery.trim().toLowerCase();
		let list = recipes.filter((r) => {
			if (dishSelectedTag !== 'all' && (!Array.isArray(r.tags) || !r.tags.includes(dishSelectedTag))) {
				return false;
			}
			if (q) {
				const inTitle = r.title.toLowerCase().includes(q);
				const inTags = Array.isArray(r.tags) && r.tags.some((t) => t.toLowerCase().includes(q));
				return inTitle || inTags;
			}
			return true;
		});

		return list.sort((a, b) => a.title.localeCompare(b.title, 'de'));
	});

	function formatLastCooked(ts: number | null | undefined): string {
		if (!ts) return 'Noch nie gekocht';
		const diffMs = Date.now() - ts;
		const days = Math.floor(diffMs / 86400_000);
		if (days <= 0) return 'Heute';
		if (days === 1) return 'Gestern';
		if (days < 7) return `vor ${days} Tagen`;
		if (days < 14) return 'vor 1 Woche';
		const weeks = Math.floor(days / 7);
		if (weeks < 5) return `vor ${weeks} Wochen`;
		const months = Math.floor(days / 30);
		return `vor ${months} Monat${months > 1 ? 'en' : ''}`;
	}

	let showBatchIngredientsModal = $state(false);
	let batchIngredients = $state<{ name: string; qty: string; category?: string; selected: boolean }[]>([]);

	let showFeedbackModal = $state(false);
	let feedbackRecipe = $state<{ id: string; title: string; notes: string } | null>(null);

	let draggedMealId = $state<string | null>(null);
	let dragOverDate = $state<string | null>(null);

	function addDaysToStr(dateStr: string, days: number): string {
		const [y, m, d] = dateStr.split('-').map(Number);
		const date = new Date(y, m - 1, d);
		date.setDate(date.getDate() + days);
		const year = date.getFullYear();
		const month = String(date.getMonth() + 1).padStart(2, '0');
		const day = String(date.getDate()).padStart(2, '0');
		return `${year}-${month}-${day}`;
	}

	function formatDayHeader(dateStr: string): { label: string; sub: string; isToday: boolean; isPast: boolean } {
		const [y, m, d] = dateStr.split('-').map(Number);
		const date = new Date(y, m - 1, d);
		const today = new Date();
		today.setHours(0, 0, 0, 0);
		const target = new Date(date);
		target.setHours(0, 0, 0, 0);

		const diffDays = Math.round((target.getTime() - today.getTime()) / 86400_000);

		let label = '';
		if (diffDays === 0) label = 'Heute';
		else if (diffDays === 1) label = 'Morgen';
		else if (diffDays === 2) label = 'Übermorgen';
		else if (diffDays === -1) label = 'Gestern';
		else if (diffDays === -2) label = 'Vorgestern';
		else {
			const weekday = date.toLocaleDateString('de-DE', { weekday: 'short' });
			label = weekday;
		}

		const sub = date.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
		return { label, sub, isToday: diffDays === 0, isPast: diffDays < 0 };
	}

	function loadEarlierDays() {
		pastDaysCount += 3;
		void reloadAll();
	}

	function hidePastDays() {
		pastDaysCount = 0;
	}

	const displayDates = $derived.by(() => {
		const dates: string[] = [];
		for (let i = -pastDaysCount; i < daysCount; i++) {
			dates.push(addDaysToStr(startDate, i));
		}
		return dates;
	});

	const upcomingPlanDays = $derived.by(() => {
		const dates: string[] = [];
		for (let i = 0; i < 7; i++) {
			dates.push(addDaysToStr(startDate, i));
		}
		return dates;
	});

	const entriesByDate = $derived.by(() => {
		const map: Record<string, MealPlanEntry[]> = {};
		for (const d of displayDates) map[d] = [];
		for (const e of entries) {
			if (!map[e.dateStr]) map[e.dateStr] = [];
			map[e.dateStr].push(e);
		}
		return map;
	});

	async function reloadAll() {
		try {
			const fetchPast = Math.max(pastDaysCount, 7);
			const queryStart = addDaysToStr(startDate, -fetchPast);
			const queryDays = fetchPast + daysCount;
			const [resPlan, resRec] = await Promise.all([
				fetch(`/api/mealplan?start=${queryStart}&days=${queryDays}`),
				fetch('/api/recipes')
			]);
			if (resPlan.ok) {
				const json = await resPlan.json();
				entries = json.entries;
				suggestions = json.suggestions;
			}
			if (resRec.ok) {
				const jsonRec = await resRec.json();
				if (jsonRec.recipes) {
					recipes = jsonRec.recipes;
					if (viewingRecipe) {
						viewingRecipe = recipes.find((r) => r.id === viewingRecipe!.id) ?? null;
					}
				}
			}
		} catch {
			/* fallback */
		}
	}

	function handleFabClick() {
		if (activeView === 'plan') {
			openNewForDate(startDate);
		} else {
			showAddMenu = true;
		}
	}

	function openNewForDate(dateStr: string, presetRecipeId = '') {
		const rec = recipes.find((r) => r.id === presetRecipeId);
		editingEntry = {
			dateStr,
			title: rec ? rec.title : '',
			recipeId: presetRecipeId,
			mealType: 'dinner',
			isLeftover: false,
			isSkipped: false,
			note: ''
		};
		showEntryModal = true;
	}

	function openEditEntry(e: MealPlanEntry) {
		editingEntry = {
			id: e.id,
			dateStr: e.dateStr,
			title: e.title,
			recipeId: e.recipeId || '',
			mealType: e.mealType,
			isLeftover: e.isLeftover,
			isSkipped: e.isSkipped,
			note: e.note
		};
		showEntryModal = true;
	}

	function openLinkedRecipe(recipeId: string) {
		const found = recipes.find((r) => r.id === recipeId);
		if (!found) return;
		showEntryModal = false;
		viewingRecipe = found;
	}

	async function mutatePlan(
		body: Record<string, unknown> | null,
		method: 'POST' | 'DELETE' = 'POST',
		url = '/api/mealplan',
		successMsg?: string,
		errorMsg = 'Aktion fehlgeschlagen'
	): Promise<boolean> {
		try {
			const res = await fetch(url, {
				method,
				headers: body ? { 'content-type': 'application/json' } : undefined,
				body: body ? JSON.stringify(body) : undefined
			});
			if (res.ok) {
				if (successMsg) showToast(successMsg);
				await reloadAll();
				return true;
			}
			showToast(errorMsg);
			return false;
		} catch {
			showToast(errorMsg);
			return false;
		}
	}

	async function moveMeal(id: string, targetDateStr: string) {
		const header = formatDayHeader(targetDateStr);
		try {
			const res = await fetch('/api/mealplan', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ action: 'move', id, targetDateStr })
			});
			if (res.ok) {
				const json = await res.json().catch(() => ({}));
				const msg =
					json.shiftedCount > 0
						? `Verschoben nach ${header.label} (+1 Tag weitergerückt)`
						: `Verschoben nach ${header.label}`;
				showToast(msg);
				await reloadAll();
			} else {
				showToast('Fehler beim Verschieben');
			}
		} catch {
			showToast('Fehler beim Verschieben');
		}
	}

	function handleDragStart(e: DragEvent, entry: MealPlanEntry) {
		if (e.dataTransfer) {
			e.dataTransfer.setData('text/plain', entry.id);
			e.dataTransfer.effectAllowed = 'move';
		}
		draggedMealId = entry.id;
	}

	function handleDragEnd() {
		draggedMealId = null;
		dragOverDate = null;
	}

	function handleDragOver(e: DragEvent, dateStr: string) {
		e.preventDefault();
		if (e.dataTransfer) {
			e.dataTransfer.dropEffect = 'move';
		}
		dragOverDate = dateStr;
	}

	function handleDragLeave(dateStr: string) {
		if (dragOverDate === dateStr) {
			dragOverDate = null;
		}
	}

	function handleDrop(e: DragEvent, targetDateStr: string) {
		e.preventDefault();
		const id = e.dataTransfer?.getData('text/plain') || draggedMealId;
		dragOverDate = null;
		draggedMealId = null;
		if (!id) return;
		const entry = entries.find((m) => m.id === id);
		if (entry && entry.dateStr !== targetDateStr) {
			moveMeal(id, targetDateStr);
		}
	}

	function handleTouchStart(e: TouchEvent, entry: MealPlanEntry) {
		draggedMealId = entry.id;
	}

	function handleTouchMove(e: TouchEvent) {
		if (!draggedMealId) return;
		const touch = e.touches[0];
		if (!touch) return;
		const el = document.elementFromPoint(touch.clientX, touch.clientY);
		const dayCard = el?.closest('.day-card') as HTMLElement | null;
		if (dayCard && dayCard.dataset.date) {
			dragOverDate = dayCard.dataset.date;
		} else {
			dragOverDate = null;
		}
	}

	function handleTouchEnd() {
		if (draggedMealId && dragOverDate) {
			const entry = entries.find((m) => m.id === draggedMealId);
			if (entry && entry.dateStr !== dragOverDate) {
				moveMeal(draggedMealId, dragOverDate);
			}
		}
		draggedMealId = null;
		dragOverDate = null;
	}

	async function saveEntryDirect(
		payload: Partial<MealPlanEntry> & { dateStr: string; title: string },
		successToast = 'Gespeichert'
	) {
		await mutatePlan(payload, 'POST', '/api/mealplan', successToast, 'Fehler beim Speichern');
	}

	async function submitEntryForm(e: Event) {
		e.preventDefault();
		if (!editingEntry) return;

		let title = editingEntry.title.trim();
		if (editingEntry.isSkipped && !title) {
			title = 'Nicht kochen';
		}
		if (editingEntry.recipeId && !title) {
			const rec = recipes.find((r) => r.id === editingEntry!.recipeId);
			if (rec) title = rec.title;
		}
		if (!title) {
			showToast('Bitte Gericht eingeben oder Rezept wählen');
			return;
		}

		const existing = editingEntry.id ? entries.find((m) => m.id === editingEntry!.id) : null;
		if (existing && existing.dateStr !== editingEntry.dateStr) {
			await moveMeal(editingEntry.id!, editingEntry.dateStr);
		}

		await saveEntryDirect({
			...editingEntry,
			title
		});
		showEntryModal = false;
		editingEntry = null;
	}

	async function deleteEntry(id: string) {
		await mutatePlan(null, 'DELETE', `/api/mealplan?id=${id}`, 'Eintrag gelöscht', 'Fehler beim Löschen');
	}

	async function saveRecipeFeedback() {
		if (!feedbackRecipe) return;
		await fetch('/api/recipes', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				action: 'update-notes',
				id: feedbackRecipe.id,
				notes: feedbackRecipe.notes
			})
		});
		showToast('Notiz gespeichert');
		showFeedbackModal = false;
		feedbackRecipe = null;
		await reloadAll();
	}

	// --- Alle Zutaten auf Einkaufsliste sammeln ---
	function collectIngredientsForPeriod() {
		const map = new Map<string, { name: string; qty: string; category?: string; selected: boolean }>();
		for (const d of displayDates) {
			const list = entriesByDate[d] || [];
			for (const entry of list) {
				if (entry.isSkipped || entry.isLeftover) continue;
				const rec = entry.recipe || (entry.recipeId ? recipes.find((r) => r.id === entry.recipeId) : null);
				if (rec && rec.ingredients) {
					for (const i of rec.ingredients) {
						const norm = normalizeName(i.name);
						if (!norm) continue;
						const existing = map.get(norm);
						if (existing) {
							existing.qty = mergeQuantities(existing.qty, i.qty || '');
						} else {
							map.set(norm, {
								name: i.name.trim(),
								qty: (i.qty || '').trim(),
								category: i.category,
								selected: !isBasicPantryItem(i.name)
							});
						}
					}
				}
			}
		}

		const ings = Array.from(map.values());
		if (!ings.length) {
			showToast('Keine Rezept-Zutaten im aktuellen Zeitraum gefunden');
			return;
		}

		batchIngredients = ings;
		showBatchIngredientsModal = true;
	}

	function pushBatchIngredientsToList() {
		const toAdd = batchIngredients.filter((i) => i.selected);
		if (toAdd.length) {
			store.add(toAdd.map((i) => ({ name: i.name, qty: i.qty, category: i.category })));
			showToast(`${toAdd.length} Zutat${toAdd.length > 1 ? 'en' : ''} auf die Liste gesetzt!`);
		}
		showBatchIngredientsModal = false;
	}

	// --- Rezepte State & Funktionen ---
	type RecipeSortKey = 'recommended' | 'last_cooked' | 'frequency' | 'title' | 'newest';
	type RecipeSortOrder = 'asc' | 'desc';

	let searchQuery = $state('');
	let selectedTag = $state('all');
	let sortBy = $state<RecipeSortKey>('recommended');
	let sortOrder = $state<RecipeSortOrder>('desc');

	function toggleSortOrder() {
		sortOrder = sortOrder === 'asc' ? 'desc' : 'asc';
	}

	function onSortByChange(newSort: RecipeSortKey) {
		sortBy = newSort;
		if (newSort === 'last_cooked' || newSort === 'title') {
			sortOrder = 'asc';
		} else {
			sortOrder = 'desc';
		}
	}

	const sortOrderLabel = $derived.by(() => {
		if (sortBy === 'last_cooked') {
			return sortOrder === 'asc' ? 'Am längsten her' : 'Kürzlich gekocht';
		}
		if (sortBy === 'frequency') {
			return sortOrder === 'desc' ? 'Am häufigsten' : 'Am seltensten';
		}
		if (sortBy === 'title') {
			return sortOrder === 'asc' ? 'A → Z' : 'Z → A';
		}
		if (sortBy === 'newest') {
			return sortOrder === 'desc' ? 'Neueste zuerst' : 'Älteste zuerst';
		}
		return sortOrder === 'desc' ? 'Beste Empfehlung' : 'Niedrigste Empfehlung';
	});

	const allTags = $derived.by(() => {
		const set = new Set<string>();
		for (const r of recipes) {
			for (const t of r.tags) set.add(t);
		}
		return Array.from(set).sort();
	});

	const filteredRecipes = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		let list = recipes.filter((r) => {
			if (selectedTag !== 'all' && !r.tags.includes(selectedTag)) return false;
			if (q) {
				const inTitle = r.title.toLowerCase().includes(q);
				const inDesc = r.description.toLowerCase().includes(q);
				const inIng = r.ingredients.some((i) => i.name.toLowerCase().includes(q));
				if (!inTitle && !inDesc && !inIng) return false;
			}
			return true;
		});

		if (sortBy === 'recommended') {
			const now = Date.now();
			const dayMs = 86400_000;
			const calcScore = (r: Recipe) => {
				const count = r.cookedCount ?? 0;
				if (!r.lastCookedAt) return 35;
				const daysAgo = Math.max(0, Math.floor((now - r.lastCookedAt) / dayMs));
				if (daysAgo <= 2) return -1000;
				if (daysAgo <= 4) return -200;
				if (daysAgo <= 7) return -20;
				return count * 15 + Math.min(daysAgo, 60);
			};
			list = [...list].sort((a, b) => {
				const diff = calcScore(b) - calcScore(a);
				return sortOrder === 'desc' ? diff : -diff;
			});
		} else if (sortBy === 'last_cooked') {
			list = [...list].sort((a, b) => {
				if (!a.lastCookedAt && !b.lastCookedAt) return 0;
				if (sortOrder === 'asc') {
					if (!a.lastCookedAt) return -1;
					if (!b.lastCookedAt) return 1;
					return a.lastCookedAt - b.lastCookedAt;
				} else {
					if (!a.lastCookedAt) return 1;
					if (!b.lastCookedAt) return -1;
					return b.lastCookedAt - a.lastCookedAt;
				}
			});
		} else if (sortBy === 'frequency') {
			list = [...list].sort((a, b) => {
				const diff = (b.cookedCount ?? 0) - (a.cookedCount ?? 0);
				return sortOrder === 'desc' ? diff : -diff;
			});
		} else if (sortBy === 'title') {
			list = [...list].sort((a, b) => {
				const diff = a.title.localeCompare(b.title, 'de');
				return sortOrder === 'asc' ? diff : -diff;
			});
		} else if (sortBy === 'newest') {
			list = [...list].sort((a, b) => {
				const diff = b.createdAt - a.createdAt;
				return sortOrder === 'desc' ? diff : -diff;
			});
		}

		return list;
	});

	let showAddMenu = $state(false);
	let viewingRecipe = $state<Recipe | null>(null);

	// Screen Wake Lock & Portionsrechner
	let viewingServings = $state(4);
	const servingRatio = $derived(
		viewingRecipe && viewingRecipe.servings > 0
			? viewingServings / viewingRecipe.servings
			: 1
	);
	let wakeLock: any = null;
	let isWakeLocked = $state(false);

	async function requestWakeLock() {
		if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
			try {
				wakeLock = await (navigator as any).wakeLock.request('screen');
				isWakeLocked = true;
				wakeLock.addEventListener('release', () => {
					isWakeLocked = false;
					wakeLock = null;
				});
			} catch {
				isWakeLocked = false;
				wakeLock = null;
			}
		}
	}

	async function releaseWakeLock() {
		if (wakeLock) {
			try {
				await wakeLock.release();
			} catch {
				/* ignore */
			}
			wakeLock = null;
			isWakeLocked = false;
		}
	}

	$effect(() => {
		if (viewingRecipe) {
			viewingServings = viewingRecipe.servings || 4;
			void requestWakeLock();
			return () => {
				void releaseWakeLock();
			};
		} else {
			void releaseWakeLock();
		}
	});

	// Foto / Bild Upload
	let photoInputEl = $state<HTMLInputElement | null>(null);
	let uploadingPhoto = $state(false);

	function triggerPhotoUpload() {
		photoInputEl?.click();
	}

	async function prepareImageForUpload(file: File): Promise<Blob | File> {
		if (typeof window === 'undefined' || typeof document === 'undefined') return file;
		// Wenn Bild bereits kompakt ist (< 1.5MB), direkt senden
		if (file.size <= 1.5 * 1024 * 1024) return file;
		try {
			return await new Promise<Blob | File>((resolve) => {
				const img = new Image();
				const url = URL.createObjectURL(file);
				img.onload = () => {
					URL.revokeObjectURL(url);
					const maxDim = 1800;
					let { width, height } = img;
					if (width > maxDim || height > maxDim) {
						if (width > height) {
							height = Math.round((height * maxDim) / width);
							width = maxDim;
						} else {
							width = Math.round((width * maxDim) / height);
							height = maxDim;
						}
					}
					const canvas = document.createElement('canvas');
					canvas.width = width;
					canvas.height = height;
					const ctx = canvas.getContext('2d');
					if (!ctx) return resolve(file);
					ctx.drawImage(img, 0, 0, width, height);
					canvas.toBlob(
						(blob) => {
							if (blob && blob.size < file.size) {
								resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }));
							} else {
								resolve(file);
							}
						},
						'image/jpeg',
						0.85
					);
				};
				img.onerror = () => {
					URL.revokeObjectURL(url);
					resolve(file);
				};
				img.src = url;
			});
		} catch {
			return file;
		}
	}

	async function handlePhotoSelected(e: Event) {
		const target = e.target as HTMLInputElement;
		const files = Array.from(target.files || []);
		if (!files.length) return;
		target.value = '';
		showAddMenu = false;
		uploadingPhoto = true;

		const count = files.length;
		showToast(
			count > 1
				? `${count} Screenshots werden analysiert (Gemini liest Rezept) …`
				: 'Foto wird analysiert (Gemini liest Rezept) …'
		);

		try {
			const formData = new FormData();
			for (const file of files) {
				const processed = await prepareImageForUpload(file);
				formData.append('images', processed, file.name);
			}

			const res = await fetch('/api/recipes', {
				method: 'POST',
				body: formData
			});
			const resData = await res.json();
			if (!res.ok) throw new Error(resData.message || 'Konnte Rezept nicht aus den Screenshots extrahieren');

			const parsed = resData.recipe;
			if (editingRecipe) {
				if (!editingRecipe.title || isNewRecipe) editingRecipe.title = parsed.title || editingRecipe.title;
				if (parsed.description) editingRecipe.description = parsed.description;
				if (parsed.servings) editingRecipe.servings = parsed.servings;
				if (parsed.prepTimeMinutes) editingRecipe.prepTimeMinutes = parsed.prepTimeMinutes;
				if (parsed.ingredients?.length) {
					const existing = editingRecipe.ingredients.filter((i) => i.name.trim());
					editingRecipe.ingredients =
						existing.length > 0 && !isNewRecipe ? [...existing, ...parsed.ingredients] : parsed.ingredients;
				}
				if (parsed.instructions?.length) {
					const existing = editingRecipe.instructions.filter((s) => s.trim());
					editingRecipe.instructions =
						existing.length > 0 && !isNewRecipe ? [...existing, ...parsed.instructions] : parsed.instructions;
				}
				if (parsed.tags?.length) {
					editingRecipe.tags = Array.from(new Set([...(editingRecipe.tags || []), ...parsed.tags]));
				}
				showToast(count > 1 ? `Rezeptdaten aus ${count} Screenshots eingefügt!` : 'Rezeptdaten aus Foto eingefügt!');
			} else {
				openEdit(
					{
						id: '',
						householdId: '',
						title: parsed.title || (count > 1 ? 'Rezept aus Screenshots' : 'Rezept aus Foto'),
						description: parsed.description || '',
						sourceUrl: '',
						servings: parsed.servings || 4,
						prepTimeMinutes: parsed.prepTimeMinutes || null,
						ingredients: parsed.ingredients || [],
						instructions: parsed.instructions || [],
						notes: '',
						tags: parsed.tags || [],
						lastCookedAt: null,
						cookedCount: 0,
						createdBy: null,
						createdAt: Date.now(),
						updatedAt: Date.now()
					},
					true
				);
				showToast(count > 1 ? `Rezept aus ${count} Screenshots erstellt!` : 'Rezept aus Foto erstellt!');
			}
		} catch (e) {
			showToast((e as Error).message || 'Konnte Rezept nicht analysieren');
		} finally {
			uploadingPhoto = false;
		}
	}

	let showImportModal = $state(false);
	let importUrl = $state('');
	let importing = $state(false);
	let importError = $state<string | null>(null);

	let showTextModal = $state(false);
	let textInput = $state('');
	let parsingText = $state(false);
	let dictating = $state(false);
	let stopDictating: (() => void) | void;
	let baseText = '';
	let recordingAudio = $state(false);
	let recorder: Recorder | null = null;

	let editingRecipe = $state<Recipe | null>(null);
	let isNewRecipe = $state(false);

	let ingredientModalRecipe = $state<Recipe | null>(null);
	let selectedIngredients = $state<Record<number, boolean>>({});

	let planModalRecipe = $state<Recipe | null>(null);
	let planDate = $state(new Date().toISOString().split('T')[0]);

	async function toggleDictate() {
		if (dictating) {
			stopDictating?.();
			dictating = false;
			return;
		}

		if (dictationSupported()) {
			dictating = true;
			baseText = textInput ? textInput.trim() + ' ' : '';
			stopDictating = dictateContinuous(
				(final, interim) => {
					textInput = baseText + final + (interim ? ' ' + interim : '');
				},
				(err) => {
					dictating = false;
					if (err && err !== 'no-speech' && err !== 'aborted') {
						showToast('Diktat: ' + err);
					}
				}
			);
			return;
		}

		if (!recordingAudio) {
			try {
				recorder = new Recorder();
				await recorder.start(60_000, () => recordingAudio && toggleDictate());
				recordingAudio = true;
			} catch {
				showToast('Kein Zugriff aufs Mikrofon');
				recorder = null;
			}
			return;
		}

		recordingAudio = false;
		parsingText = true;
		try {
			const blob = await recorder!.stop();
			const res = await fetch('/api/recipes', {
				method: 'POST',
				headers: { 'content-type': blob.type || 'audio/webm' },
				body: blob
			});
			const resData = await res.json();
			if (!res.ok) throw new Error(resData.message || 'Konnte Audio nicht verarbeiten');

			showTextModal = false;
			textInput = '';
			openEdit(
				{
					id: '',
					householdId: '',
					title: resData.recipe.title || 'Eingesprochenes Gericht',
					description: resData.recipe.description || '',
					sourceUrl: '',
					servings: resData.recipe.servings || 4,
					prepTimeMinutes: resData.recipe.prepTimeMinutes || null,
					ingredients: resData.recipe.ingredients || [],
					instructions: resData.recipe.instructions || [],
					notes: '',
					tags: resData.recipe.tags || [],
					lastCookedAt: null,
					cookedCount: 0,
					createdBy: null,
					createdAt: Date.now(),
					updatedAt: Date.now()
				},
				true
			);
		} catch (e) {
			showToast((e as Error).message);
		} finally {
			parsingText = false;
			recorder = null;
		}
	}

	async function handleImportUrl() {
		if (!importUrl.trim()) return;
		importing = true;
		importError = null;
		try {
			const res = await fetch('/api/recipes', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ action: 'import-url', url: importUrl.trim() })
			});
			const resData = await res.json();
			if (!res.ok) throw new Error(resData.message || 'Import fehlgeschlagen');

			showImportModal = false;
			importUrl = '';
			openEdit(
				{
					id: '',
					householdId: '',
					title: resData.recipe.title || 'Importiertes Rezept',
					description: resData.recipe.description || '',
					sourceUrl: resData.recipe.sourceUrl || '',
					servings: resData.recipe.servings || 4,
					prepTimeMinutes: resData.recipe.prepTimeMinutes || null,
					ingredients: resData.recipe.ingredients || [],
					instructions: resData.recipe.instructions || [],
					notes: '',
					tags: resData.recipe.tags || [],
					lastCookedAt: null,
					cookedCount: 0,
					createdBy: null,
					createdAt: Date.now(),
					updatedAt: Date.now()
				},
				true
			);
		} catch (e) {
			importError = (e as Error).message;
		} finally {
			importing = false;
		}
	}

	async function handleParseText() {
		if (!textInput.trim()) return;
		parsingText = true;
		try {
			const res = await fetch('/api/recipes', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ action: 'parse-text', text: textInput.trim() })
			});
			const resData = await res.json();
			if (!res.ok) throw new Error(resData.message || 'Parsing fehlgeschlagen');

			showTextModal = false;
			textInput = '';
			openEdit(
				{
					id: '',
					householdId: '',
					title: resData.recipe.title || 'Neues Gericht',
					description: resData.recipe.description || '',
					sourceUrl: '',
					servings: resData.recipe.servings || 4,
					prepTimeMinutes: resData.recipe.prepTimeMinutes || null,
					ingredients: resData.recipe.ingredients || [],
					instructions: resData.recipe.instructions || [],
					notes: '',
					tags: resData.recipe.tags || [],
					lastCookedAt: null,
					cookedCount: 0,
					createdBy: null,
					createdAt: Date.now(),
					updatedAt: Date.now()
				},
				true
			);
		} catch (e) {
			showToast((e as Error).message);
		} finally {
			parsingText = false;
		}
	}

	function openNewRecipe() {
		showAddMenu = false;
		isNewRecipe = true;
		editingRecipe = {
			id: '',
			householdId: '',
			title: '',
			description: '',
			sourceUrl: '',
			servings: 4,
			prepTimeMinutes: null,
			ingredients: [{ name: '', qty: '', category: 'sonstiges' }],
			instructions: [''],
			notes: '',
			tags: [],
			lastCookedAt: null,
			cookedCount: 0,
			createdBy: null,
			createdAt: Date.now(),
			updatedAt: Date.now()
		};
	}

	function openEdit(r: Recipe, isNew = false) {
		viewingRecipe = null;
		isNewRecipe = isNew;
		editingRecipe = JSON.parse(JSON.stringify(r));
		if (!editingRecipe!.ingredients.length) {
			editingRecipe!.ingredients.push({ name: '', qty: '', category: 'sonstiges' });
		}
		if (!editingRecipe!.instructions.length) {
			editingRecipe!.instructions.push('');
		}
	}

	function addIngredientRow() {
		if (!editingRecipe) return;
		editingRecipe.ingredients = [...editingRecipe.ingredients, { name: '', qty: '', category: 'sonstiges' }];
	}

	function removeIngredientRow(index: number) {
		if (!editingRecipe) return;
		editingRecipe.ingredients = editingRecipe.ingredients.filter((_, i) => i !== index);
	}

	function addInstructionRow() {
		if (!editingRecipe) return;
		editingRecipe.instructions = [...editingRecipe.instructions, ''];
	}

	function removeInstructionRow(index: number) {
		if (!editingRecipe) return;
		editingRecipe.instructions = editingRecipe.instructions.filter((_, i) => i !== index);
	}

	async function saveRecipeForm(e: Event) {
		e.preventDefault();
		if (!editingRecipe || !editingRecipe.title.trim()) return;

		try {
			const res = await fetch('/api/recipes', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(editingRecipe)
			});
			if (!res.ok) throw new Error('Speichern fehlgeschlagen');
			const json = await res.json();
			const savedRecipe = json.recipe;

			if (pendingMealPlanLink && savedRecipe) {
				const link = pendingMealPlanLink;
				pendingMealPlanLink = null;
				await saveEntryDirect(
					{
						...link,
						title: savedRecipe.title,
						recipeId: savedRecipe.id,
						isSkipped: false
					},
					`Rezept „${savedRecipe.title}“ gespeichert & im Plan verknüpft!`
				);
			} else {
				showToast(`Rezept „${editingRecipe.title}“ gespeichert`);
			}

			editingRecipe = null;
			await reloadAll();
		} catch (e) {
			showToast((e as Error).message);
		}
	}

	async function deleteRecipe(id: string) {
		const target = recipes.find((r) => r.id === id);
		const backup = target ? { ...target } : null;
		editingRecipe = null;
		viewingRecipe = null;
		try {
			await fetch(`/api/recipes?id=${id}`, { method: 'DELETE' });
			await reloadAll();
			toast.show(
				backup ? `„${backup.title}“ gelöscht` : 'Rezept gelöscht',
				backup
					? async () => {
							await fetch('/api/recipes', {
								method: 'POST',
								headers: { 'content-type': 'application/json' },
								body: JSON.stringify(backup)
							});
							await reloadAll();
					  }
					: undefined
			);
		} catch {
			toast.show('Löschen fehlgeschlagen');
		}
	}

	async function markCooked(id: string) {
		await fetch('/api/recipes', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'cooked', id })
		});
		showToast('Als heute gekocht markiert');
		await reloadAll();
	}

	let ingredientModalFactor = $state(1);

	function openIngredientModal(r: Recipe, factor = 1) {
		viewingRecipe = null;
		ingredientModalRecipe = r;
		ingredientModalFactor = factor;
		const sel: Record<number, boolean> = {};
		r.ingredients.forEach((ing, idx) => {
			sel[idx] = !isBasicPantryItem(ing.name);
		});
		selectedIngredients = sel;
	}

	function pushIngredientsToList() {
		if (!ingredientModalRecipe) return;
		const factor = ingredientModalFactor || 1;
		const toAdd = ingredientModalRecipe.ingredients
			.filter((_, idx) => selectedIngredients[idx])
			.map((i) => ({
				name: i.name,
				qty: scaleQuantity(i.qty || '', factor),
				category: i.category
			}));

		if (toAdd.length) {
			store.add(toAdd);
			showToast(`${toAdd.length} Zutat${toAdd.length > 1 ? 'en' : ''} auf die Einkaufsliste gesetzt!`);
		}
		ingredientModalRecipe = null;
		ingredientModalFactor = 1;
	}

	function openPlanModal(r: Recipe) {
		viewingRecipe = null;
		planModalRecipe = r;
		planDate = startDate;
	}

	async function addToMealPlanForDate(targetDate: string) {
		if (!planModalRecipe) return;
		const recipeTitle = planModalRecipe.title;
		const recipeId = planModalRecipe.id;
		const h = formatDayHeader(targetDate);
		try {
			await fetch('/api/mealplan', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					dateStr: targetDate,
					title: recipeTitle,
					recipeId,
					mealType: 'dinner'
				})
			});
			showToast(`„${recipeTitle}“ für ${h.label} eingeplant!`);
			planModalRecipe = null;
			await reloadAll();
		} catch {
			showToast('Konnte nicht eingeplant werden');
		}
	}
</script>

<svelte:head>
	<title>{activeView === 'plan' ? 'Wochenplan' : 'Rezepte'} · Haushaltsplaner</title>
</svelte:head>

<main class="page list-page">
	<header class="topbar">
		<h1>{activeView === 'plan' ? 'Wochenplan' : 'Rezepte'}</h1>
		<div class="header-actions">
			{#if activeView === 'plan'}
				<button class="primary sm pill-btn" onclick={collectIngredientsForPeriod} title="Zutaten auf Einkaufsliste setzen">
					<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<circle cx="9" cy="21" r="1" />
						<circle cx="20" cy="21" r="1" />
						<path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
					</svg>
					<span>Zutaten</span>
				</button>
			{:else}
				<button class="primary sm pill-btn" onclick={() => (showAddMenu = true)}>+ Rezept</button>
			{/if}
			<a href="/einstellungen" class="header-icon-btn" aria-label="Einstellungen" title="Einstellungen">
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<circle cx="12" cy="12" r="3" />
					<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
				</svg>
			</a>
		</div>
	</header>

	<!-- Claude-style Pill Menu: Clean & No Emojis -->
	<div class="view-pill-bar">
		<div class="pill-nav" role="tablist" aria-label="Ansicht">
			<button
				type="button"
				role="tab"
				class="pill-nav-btn"
				class:active={activeView === 'plan'}
				aria-selected={activeView === 'plan'}
				onclick={() => setView('plan')}
			>
				<span>Wochenplan</span>
			</button>
			<button
				type="button"
				role="tab"
				class="pill-nav-btn"
				class:active={activeView === 'recipes'}
				aria-selected={activeView === 'recipes'}
				onclick={() => setView('recipes')}
			>
				<span>Rezepte</span>
				{#if recipes.length > 0}
					<span class="pill-badge">{recipes.length}</span>
				{/if}
			</button>
		</div>
	</div>

	{#if activeView === 'plan'}
		<!-- Inspirations-Leiste: Rezeptideen im oberen Content-Flow -->
		{#if visibleSuggestions.length > 0}
			<section class="top-suggestions-section" aria-label="Rezeptideen">
				<div class="top-suggestions-header">
					<div class="top-suggestions-title">
						<span class="sugg-badge-icon">💡</span>
						<strong>Rezeptideen</strong>
						<span class="chip-badge">{visibleSuggestions.length}</span>
					</div>
					<button
						type="button"
						class="sugg-toggle-btn"
						onclick={() => (suggestionsCollapsed = !suggestionsCollapsed)}
						aria-label={suggestionsCollapsed ? 'Rezeptideen anzeigen' : 'Rezeptideen ausblenden'}
					>
						{suggestionsCollapsed ? 'Anzeigen' : 'Ausblenden'}
					</button>
				</div>

				{#if !suggestionsCollapsed}
					<div class="top-suggestions-scroll" role="region" aria-label="Rezeptvorschläge">
						{#each visibleSuggestions as s (s.id)}
							<div class="suggestion-card">
								<button
									type="button"
									class="suggestion-card-main"
									onclick={() => openPlanModal(s)}
									title="„{s.title}“ ansehen & einplanen"
								>
									<span class="suggestion-title">{s.title}</span>
									{#if s.prepTimeMinutes}
										<span class="suggestion-meta">⏱ {s.prepTimeMinutes}m</span>
									{/if}
								</button>
								<button
									type="button"
									class="suggestion-add-btn"
									onclick={() => openPlanModal(s)}
									title="„{s.title}“ einplanen"
									aria-label="„{s.title}“ einplanen"
								>
									<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
										<line x1="12" y1="5" x2="12" y2="19" />
										<line x1="5" y1="12" x2="19" y2="12" />
									</svg>
								</button>
							</div>
						{/each}
					</div>
				{/if}
			</section>
		{/if}
		<!-- Button nach oben: Vergangene Tage laden / ausblenden -->
		<div class="past-days-toggle-row">
			{#if pastDaysCount === 0}
				<button
					type="button"
					class="ghost-btn past-load-btn"
					onclick={loadEarlierDays}
					title="Vergangene Tage anzeigen"
				>
					<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<polyline points="18 15 12 9 6 15" />
					</svg>
					<span>Frühere Tage anzeigen</span>
				</button>
			{:else}
				<div class="past-days-expanded-bar">
					<button
						type="button"
						class="ghost-btn sm past-load-btn"
						onclick={loadEarlierDays}
						title="Weitere 3 Tage zurück laden"
					>
						<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<polyline points="18 15 12 9 6 15" />
						</svg>
						<span>Noch früher (+3 Tage)</span>
					</button>
					<button
						type="button"
						class="ghost-btn sm past-hide-btn"
						onclick={hidePastDays}
						title="Vergangene Tage wieder ausblenden"
					>
						<span>Ausblenden</span>
					</button>
				</div>
			{/if}
		</div>

		<!-- Tages-Karten -->
		<div class="days-container stack">
			{#each displayDates as dateStr (dateStr)}
				{@const h = formatDayHeader(dateStr)}
				{@const dayEntries = entriesByDate[dateStr] || []}

				<div
					class="card day-card"
					class:today={h.isToday}
					class:past={h.isPast}
					class:drag-target={dragOverDate === dateStr}
					data-date={dateStr}
					role="group"
					aria-label="{h.label} {h.sub}"
					ondragover={(e) => handleDragOver(e, dateStr)}
					ondragleave={() => handleDragLeave(dateStr)}
					ondrop={(e) => handleDrop(e, dateStr)}
				>
					<div class="day-head">
						<div class="day-title">
							<span class="day-badge" class:badge-today={h.isToday}>{h.label}</span>
							<span class="day-date muted">{h.sub}</span>
						</div>
						<div class="day-head-actions">
							<button class="sm icon-text-btn" onclick={() => openNewForDate(dateStr)}>+ Planen</button>
						</div>
					</div>

					{#if dayEntries.length === 0}
						<button type="button" class="day-empty" onclick={() => openNewForDate(dateStr)}>
							<span class="muted small">Noch nichts geplant</span>
						</button>
					{:else}
						<ul class="day-meal-list">
							{#each dayEntries as entry (entry.id)}
								<li
									class="meal-item"
									class:cooked={entry.cooked}
									class:skipped={entry.isSkipped}
									class:is-dragging={draggedMealId === entry.id}
									draggable="true"
									ondragstart={(e) => handleDragStart(e, entry)}
									ondragend={handleDragEnd}
								>
									<div
										class="drag-handle"
										role="button"
										tabindex="0"
										title="Verschieben"
										aria-label="Verschieben"
										ontouchstart={(e) => handleTouchStart(e, entry)}
										ontouchmove={handleTouchMove}
										ontouchend={handleTouchEnd}
									>
										⠿
									</div>

									<button
										type="button"
										class="meal-body text-left-btn"
										onclick={() => openEditEntry(entry)}
										title="Bearbeiten"
									>
										<div class="meal-title-row">
											<strong>{entry.title}</strong>
											{#if entry.isSkipped || entry.isLeftover}
												<span class="tag-badge not-cooking">🍽️ Nicht kochen</span>
											{/if}
											{#if entry.recipeId}
												<span class="tag-badge recipe">📖 Rezept</span>
											{/if}
											{#if entry.mealType === 'lunch'}
												<span class="tag-badge lunch">Mittag</span>
											{/if}
										</div>
										{#if entry.note}
											<p class="meal-note muted small">{entry.note}</p>
										{/if}
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{/each}
		</div>
	{:else}
		<!-- Rezepte Ansicht -->
		<div class="search-and-chips">
			<div class="filter-row">
				<div class="search-box">
					<svg class="search-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
						<circle cx="11" cy="11" r="8" />
						<line x1="21" y1="21" x2="16.65" y2="16.65" />
					</svg>
					<input
						type="search"
						bind:value={searchQuery}
						placeholder="Rezept oder Zutat suchen …"
						aria-label="Rezepte suchen"
					/>
					{#if searchQuery}
						<button
							type="button"
							class="search-clear-btn"
							onclick={() => (searchQuery = '')}
							aria-label="Suche leeren"
						>
							✕
						</button>
					{/if}
				</div>
				<select
					class="compact-select"
					bind:value={sortBy}
					onchange={(e) => onSortByChange(e.currentTarget.value as RecipeSortKey)}
					aria-label="Sortierung"
				>
					<option value="recommended">⭐ Empfehlung</option>
					<option value="last_cooked">🕒 Zuletzt gekocht</option>
					<option value="frequency">🔥 Häufigkeit</option>
					<option value="title">🔤 Name</option>
					<option value="newest">🆕 Erstellt</option>
				</select>
				<button
					type="button"
					class="sort-toggle-btn"
					onclick={toggleSortOrder}
					title={`Richtung: ${sortOrderLabel} (Klicken zum Umkehren)`}
					aria-label={`Richtung: ${sortOrderLabel} (Klicken zum Umkehren)`}
				>
					<span class="sort-icon">{sortOrder === 'asc' ? '↑' : '↓'}</span>
					<span class="sort-text">{sortOrderLabel}</span>
				</button>
			</div>

			{#if allTags.length}
				<div class="category-chips">
					<button class="chip" class:active={selectedTag === 'all'} onclick={() => (selectedTag = 'all')}>
						Alle <span class="chip-badge">{recipes.length}</span>
					</button>
					{#each allTags as tag}
						{@const tagCount = recipes.filter((r) => r.tags?.includes(tag)).length}
						<button class="chip" class:active={selectedTag === tag} onclick={() => (selectedTag = tag)}>
							#{tag}{#if tagCount > 0} <span class="chip-badge">{tagCount}</span>{/if}
						</button>
					{/each}
				</div>
			{/if}
		</div>

		{#if filteredRecipes.length === 0}
			<div class="empty-state-card">
				{#if recipes.length === 0}
					<div class="empty-icon">🍳</div>
					<p class="big">Noch keine Rezepte angelegt</p>
					<p class="muted small">
						Füge eure Lieblingsgerichte per Foto, Sprache, Link-Import oder manuell hinzu.
					</p>
					<button class="primary sm pill-btn" onclick={() => (showAddMenu = true)}>+ Erstes Rezept anlegen</button>
				{:else}
					<div class="empty-icon">🔍</div>
					<p class="big">Kein Rezept gefunden</p>
					<p class="muted small">
						{#if searchQuery.trim()}
							Kein Treffer für „{searchQuery.trim()}“.
						{:else}
							Keine Rezepte mit den gewählten Filtern.
						{/if}
					</p>
					<div class="picker-actions-row">
						{#if searchQuery.trim()}
							<button
								type="button"
								class="primary sm pill-btn"
								onclick={() => createRecipeFromFreitext(searchQuery)}
							>
								+ Rezept erstellen
							</button>
							<button
								type="button"
								class="ghost-btn sm pill-btn"
								onclick={() => { searchQuery = ''; selectedTag = 'all'; }}
							>
								Suche leeren
							</button>
						{:else}
							<button
								type="button"
								class="ghost-btn sm pill-btn"
								onclick={() => (selectedTag = 'all')}
							>
								Filter zurücksetzen
							</button>
							<button
								type="button"
								class="primary sm pill-btn"
								onclick={() => (showAddMenu = true)}
							>
								+ Rezept anlegen
							</button>
						{/if}
					</div>
				{/if}
			</div>
		{:else}
			<div class="recipe-grid">
				{#each filteredRecipes as r (r.id)}
					<article class="recipe-card">
						<div
							class="recipe-card-body"
							onclick={() => (viewingRecipe = r)}
							role="button"
							tabindex="0"
							onkeydown={(e) => e.key === 'Enter' && (viewingRecipe = r)}
						>
							<div class="recipe-header">
								<h3>{r.title}</h3>
								{#if r.prepTimeMinutes}
									<span class="time-badge">⏱ {r.prepTimeMinutes} Min.</span>
								{/if}
							</div>

							{#if r.description}
								<p class="desc muted small">{r.description}</p>
							{/if}

							{#if r.notes}
								<div class="recipe-note-preview">
									💡 <span>{r.notes}</span>
								</div>
							{/if}
						</div>

						<div class="recipe-footer">
							<span class="recipe-meta" onclick={() => (viewingRecipe = r)} role="presentation">
								{r.ingredients.length} Zutaten · <span title={r.lastCookedAt ? `Zuletzt am ${new Date(r.lastCookedAt).toLocaleDateString('de-DE')}` : 'Noch nie gekocht'}>{formatLastCooked(r.lastCookedAt)}</span> · {r.cookedCount ?? 0}× gekocht
							</span>
							<div class="recipe-quick-btns">
								<button class="pill-action" title="Zutaten auf Einkaufsliste" onclick={() => openIngredientModal(r)}>
									+ Einkauf
								</button>
								<button class="pill-action" title="Im Wochenplan einplanen" onclick={() => openPlanModal(r)}>
									+ Plan
								</button>
							</div>
						</div>
					</article>
				{/each}
			</div>
		{/if}
	{/if}
</main>

<!-- Vertikaler Doppel-FAB (Secondary Plus-Button über Assistant-FAB) -->
<button
	type="button"
	class="fab-secondary"
	onclick={handleFabClick}
	aria-label={activeView === 'plan' ? 'Gericht für heute planen' : 'Neues Rezept anlegen'}
	title={activeView === 'plan' ? 'Gericht für heute planen' : 'Neues Rezept anlegen'}
>
	<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
		<line x1="12" y1="5" x2="12" y2="19" />
		<line x1="5" y1="12" x2="19" y2="12" />
	</svg>
</button>

<AppTabs dueCount={store.dueSuggestions.length} tasksDueCount={data.tasksDueCount} />

<!-- Modal: Eintrag einplanen / bearbeiten -->
{#if showEntryModal && editingEntry}
	<div class="sheet-backdrop" role="presentation" onclick={() => (showEntryModal = false)}></div>
	<form class="sheet stack" onsubmit={submitEntryForm}>
		<div class="sheet-handle"></div>
		<h2>{editingEntry.id ? 'Eintrag anpassen' : `${formatDayHeader(editingEntry.dateStr).label} planen`}</h2>

		<div class="checkbox-group">
			<label class="checkbox-label">
				<input type="checkbox" bind:checked={editingEntry.isSkipped} />
				<span>🍽️ Nicht kochen (Reste, Auswärts, Einladung)</span>
			</label>
		</div>

		<label>
			Datum
			<input type="date" bind:value={editingEntry.dateStr} required />
		</label>

		{#if editingEntry.isSkipped}
			<label>
				Notiz
				<input
					bind:value={editingEntry.title}
					placeholder="z. B. Reste, Restaurant, Einladung"
				/>
			</label>
			<div class="quick-chips">
				<button type="button" class="quick-chip" onclick={() => { if (editingEntry) editingEntry.title = 'Reste'; }}>
					🍱 Reste
				</button>
				<button type="button" class="quick-chip" onclick={() => { if (editingEntry) editingEntry.title = 'Restaurant'; }}>
					🍽️ Restaurant
				</button>
				<button type="button" class="quick-chip" onclick={() => { if (editingEntry) editingEntry.title = 'Bestellen'; }}>
					🍕 Bestellen
				</button>
				<button type="button" class="quick-chip" onclick={() => { if (editingEntry) editingEntry.title = 'Einladung'; }}>
					👥 Einladung
				</button>
			</div>
		{:else}
			<div class="dish-field">
				<label>
					Gericht
					<div class="dish-input-row">
						<input
							bind:value={editingEntry.title}
							placeholder="z. B. Spaghetti oder Döner"
							oninput={() => {
								if (editingEntry?.recipeId) {
									const r = recipes.find((rec) => rec.id === editingEntry!.recipeId);
									if (!r || r.title !== editingEntry!.title) editingEntry!.recipeId = '';
								}
							}}
						/>
						<button
							type="button"
							class="recipe-btn"
							onclick={() => openDishPicker(editingEntry?.title || '')}
						>
							📖 Rezepte
						</button>
					</div>
				</label>

				{#if editingEntry.recipeId}
					{@const currentRecipeId = editingEntry.recipeId}
					<div class="recipe-linked-info">
						<button
							type="button"
							class="sm pill-btn recipe-open-btn"
							onclick={() => openLinkedRecipe(currentRecipeId)}
						>
							Zum Rezept ›
						</button>
					</div>
				{:else if editingEntry.title.trim()}
					<div class="recipe-linked-info">
						<button
							type="button"
							class="link-btn small muted"
							onclick={() => createRecipeFromFreitext(editingEntry!.title)}
						>
							+ Als Rezept anlegen
						</button>
					</div>
				{/if}
			</div>
		{/if}

		<div class="form-row">
			<label>
				Tageszeit
				<select bind:value={editingEntry.mealType}>
					<option value="dinner">Abendessen</option>
					<option value="lunch">Mittagessen</option>
					<option value="any">Beliebig</option>
				</select>
			</label>
		</div>

		{#if !editingEntry.isSkipped}
			<label>
				Notiz (optional)
				<input bind:value={editingEntry.note} placeholder="z. B. Patrick kocht, mit Salat" />
			</label>
		{/if}

		<div class="modal-footer-row">
			{#if editingEntry.id}
				<button
					type="button"
					class="danger text-btn"
					onclick={() => {
						const id = editingEntry?.id;
						showEntryModal = false;
						if (id) deleteEntry(id);
					}}
				>
					✕ Löschen
				</button>
			{:else}
				<div></div>
			{/if}
			<div class="row">
				<button type="button" onclick={() => (showEntryModal = false)}>Abbrechen</button>
				<button class="primary" type="submit">Speichern</button>
			</div>
		</div>
	</form>
{/if}

<!-- Pop-up Modal: Rezept oder freies Gericht auswählen mit Suche -->
{#if showDishPicker}
	<div class="sheet-backdrop dish-picker-backdrop" role="presentation" onclick={closeDishPicker}></div>
	<div class="sheet dish-picker-sheet stack" role="dialog" aria-modal="true" aria-label="Rezept oder Gericht wählen">
		<div class="sheet-handle"></div>

		<div class="sheet-header">
			<h3>Rezept auswählen</h3>
			<button type="button" class="close-btn" onclick={closeDishPicker} aria-label="Schließen">✕</button>
		</div>

		<div class="dish-search-bar">
			<div class="search-box">
				<svg class="search-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
					<circle cx="11" cy="11" r="8" />
					<line x1="21" y1="21" x2="16.65" y2="16.65" />
				</svg>
				<input
					bind:this={dishSearchInputEl}
					type="search"
					bind:value={dishSearchQuery}
					onkeydown={handleDishSearchKeydown}
					placeholder="Rezept suchen …"
					aria-label="Rezept suchen"
				/>
				{#if dishSearchQuery}
					<button
						type="button"
						class="search-clear-btn"
						onclick={() => (dishSearchQuery = '')}
						aria-label="Suche leeren"
					>
						✕
					</button>
				{/if}
			</div>
		</div>

		{#if dishPickerTags.length > 0}
			<div class="category-chips dish-tag-chips">
				<button
					type="button"
					class="chip"
					class:active={dishSelectedTag === 'all'}
					onclick={() => (dishSelectedTag = 'all')}
				>
					Alle
				</button>
				{#each dishPickerTags as tag}
					<button
						type="button"
						class="chip"
						class:active={dishSelectedTag === tag}
						onclick={() => (dishSelectedTag = tag)}
					>
						{tag}
					</button>
				{/each}
			</div>
		{/if}

		<div class="dish-picker-list">
			{#if filteredRecipesForPicker.length === 0}
				<div class="picker-empty-state">
					<p class="muted small">Kein passendes Rezept gefunden.</p>
					{#if dishSearchQuery.trim()}
						<div class="picker-actions-row">
							<button
								type="button"
								class="ghost-btn sm pill-btn"
								onclick={() => selectFreitext(dishSearchQuery)}
							>
								Als Text planen
							</button>
							<button
								type="button"
								class="primary sm pill-btn"
								onclick={() => createRecipeFromFreitext(dishSearchQuery)}
							>
								+ Als Rezept anlegen
							</button>
						</div>
					{/if}
				</div>
			{:else}
				<div class="dish-recipe-items">
					{#each filteredRecipesForPicker as r (r.id)}
						<div
							class="dish-recipe-item"
							class:selected={editingEntry?.recipeId === r.id}
							role="button"
							tabindex="0"
							onclick={() => selectRecipe(r)}
							onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && selectRecipe(r)}
						>
							<div class="dish-item-main">
								<div class="dish-item-title-row">
									<strong class="dish-item-title">{r.title}</strong>
									{#if r.prepTimeMinutes}
										<span class="time-badge">⏱ {r.prepTimeMinutes}m</span>
									{/if}
								</div>
								{#if (r.tags && r.tags.length) || r.lastCookedAt}
									<div class="dish-item-meta">
										{#if r.tags && r.tags.length}
											<span class="dish-item-tags">{r.tags.slice(0, 2).join(' · ')}</span>
										{/if}
										{#if r.lastCookedAt}
											<span>• {formatLastCooked(r.lastCookedAt)}</span>
										{/if}
										{#if r.cookedCount}
											<span>• {r.cookedCount}× gekocht</span>
										{/if}
									</div>
								{/if}
							</div>
							<div class="dish-item-action">
								<button
									type="button"
									class="dish-plan-icon-btn"
									title="„{r.title}“ einplanen"
									aria-label="„{r.title}“ einplanen"
									onclick={(e) => {
										e.stopPropagation();
										void selectRecipe(r);
									}}
								>
									<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
										<rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
										<line x1="16" y1="2" x2="16" y2="6" />
										<line x1="8" y1="2" x2="8" y2="6" />
										<line x1="3" y1="10" x2="21" y2="10" />
									</svg>
								</button>
							</div>
						</div>
					{/each}
				</div>

				{#if dishSearchQuery.trim() && !filteredRecipesForPicker.some((r) => r.title.toLowerCase() === dishSearchQuery.trim().toLowerCase())}
					<div class="picker-actions-bottom">
						<button
							type="button"
							class="ghost-btn sm pill-btn"
							onclick={() => selectFreitext(dishSearchQuery)}
						>
							Als Text planen
						</button>
						<button
							type="button"
							class="primary sm pill-btn"
							onclick={() => createRecipeFromFreitext(dishSearchQuery)}
						>
							+ Als Rezept anlegen
						</button>
					</div>
				{/if}
			{/if}
		</div>

		<div class="picker-footer">
			<button type="button" class="sm" onclick={closeDishPicker}>Schließen</button>
		</div>
	</div>
{/if}



<!-- Modal: Feedback / Notiz für nächstes Mal -->
{#if showFeedbackModal && feedbackRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => (showFeedbackModal = false)}></div>
	<div class="sheet stack">
		<h2>👨‍🍳 Wie war „{feedbackRecipe.title}“?</h2>
		<p class="muted small">Halte kurz fest, was beim nächsten Mal beachtet werden soll:</p>
		<textarea
			bind:value={feedbackRecipe.notes}
			rows="3"
			placeholder="Notiz für das nächste Mal ..."
		></textarea>
		<div class="row">
			<button type="button" onclick={() => (showFeedbackModal = false)}>Schließen</button>
			<button class="primary" onclick={saveRecipeFeedback}>Notiz speichern</button>
		</div>
	</div>
{/if}



<!-- Modal: Zutaten des gesamten Plans auf Einkaufsliste übernehmen -->
{#if showBatchIngredientsModal}
	<div class="sheet-backdrop" role="presentation" onclick={() => (showBatchIngredientsModal = false)}></div>
	<div class="sheet stack">
		<h2>🛒 Zutaten für die geplanten Tage</h2>
		<p class="muted small">Wähle aus, was auf die Liste soll:</p>
		<div class="ingredient-checklist">
			{#each batchIngredients as ing}
				<label class="checkbox-label">
					<input type="checkbox" bind:checked={ing.selected} />
					<span><strong>{ing.qty ? `${ing.qty} ` : ''}</strong>{ing.name}</span>
				</label>
			{/each}
		</div>
		<div class="row">
			<button type="button" onclick={() => (showBatchIngredientsModal = false)}>Abbrechen</button>
			<button class="primary" onclick={pushBatchIngredientsToList}>Auf Einkaufsliste (+)</button>
		</div>
	</div>
{/if}



<!-- Sheet: Rezept hinzufügen Auswahlmenü -->
{#if showAddMenu}
	<div class="sheet-backdrop" role="presentation" onclick={() => (showAddMenu = false)}></div>
	<div class="sheet stack">
		<div class="sheet-handle"></div>
		<div class="sheet-header">
			<h2>Neues Rezept anlegen</h2>
			<button type="button" class="close-btn" onclick={() => (showAddMenu = false)}>✕</button>
		</div>
		<div class="action-choice-list">
			<button
				class="action-choice-card"
				onclick={triggerPhotoUpload}
				disabled={uploadingPhoto}
			>
				<span class="choice-icon">📷</span>
				<div>
					<strong>Fotos oder Screenshots</strong>
					<span class="muted small">Rezept-Screenshots oder Kochbuchseiten (auch mehrere gleichzeitig)</span>
				</div>
			</button>
			<button
				class="action-choice-card"
				onclick={() => {
					showAddMenu = false;
					showTextModal = true;
				}}
			>
				<span class="choice-icon">🎤</span>
				<div>
					<strong>Einsprechen oder Text einfügen</strong>
					<span class="muted small">Erzähl frei Schnauze – KI erkennt Zutaten & Schritte</span>
				</div>
			</button>
			<button
				class="action-choice-card"
				onclick={() => {
					showAddMenu = false;
					showImportModal = true;
				}}
			>
				<span class="choice-icon">🌐</span>
				<div>
					<strong>Von Webseite importieren</strong>
					<span class="muted small">Link von Chefkoch, Food-Blogs & Co. einfügen</span>
				</div>
			</button>
			<button class="action-choice-card" onclick={openNewRecipe}>
				<span class="choice-icon">✍️</span>
				<div>
					<strong>Manuell eintragen</strong>
					<span class="muted small">Eigenes Rezept Schritt für Schritt ausfüllen</span>
				</div>
			</button>
		</div>
	</div>
{/if}

<input
	type="file"
	bind:this={photoInputEl}
	accept="image/*"
	multiple
	style="display:none"
	onchange={handlePhotoSelected}
/>



<!-- Sheet: Rezept-Leseansicht (Detailansicht zum Kochen) -->
{#if viewingRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => (viewingRecipe = null)}></div>
	<div class="sheet stack recipe-detail-sheet">
		<div class="sheet-handle"></div>
		<div class="sheet-header">
			<div>
				<h2>{viewingRecipe.title}</h2>
				<div class="detail-submeta muted small">
					<div class="servings-stepper" aria-label="Portionen anpassen">
						<button
							type="button"
							class="stepper-btn"
							onclick={() => { if (viewingServings > 1) viewingServings--; }}
							disabled={viewingServings <= 1}
							aria-label="Eine Portion weniger"
						>−</button>
						<span class="servings-value"><strong>{viewingServings}</strong> Portionen</span>
						<button
							type="button"
							class="stepper-btn"
							onclick={() => { if (viewingServings < 24) viewingServings++; }}
							disabled={viewingServings >= 24}
							aria-label="Eine Portion mehr"
						>+</button>
						{#if viewingServings !== (viewingRecipe.servings || 4)}
							<button
								type="button"
								class="stepper-reset"
								onclick={() => { viewingServings = viewingRecipe?.servings || 4; }}
								title="Auf Original ({viewingRecipe.servings || 4}) zurücksetzen"
							>↺</button>
						{/if}
					</div>

					{#if viewingRecipe.prepTimeMinutes}<span>· ⏱ {viewingRecipe.prepTimeMinutes} Min.</span>{/if}
					<span title={viewingRecipe.lastCookedAt ? `Zuletzt am ${new Date(viewingRecipe.lastCookedAt).toLocaleDateString('de-DE')}` : 'Noch nie gekocht'}>· {formatLastCooked(viewingRecipe.lastCookedAt)}</span>
					<span>· {viewingRecipe.cookedCount ?? 0}× gekocht</span>

					{#if isWakeLocked}
						<span class="wakelock-pill" title="Bildschirm bleibt beim Kochen aktiv">☀️ Display aktiv</span>
					{/if}
				</div>
			</div>
			<button type="button" class="close-btn" onclick={() => (viewingRecipe = null)}>✕</button>
		</div>

		{#if viewingRecipe.description}
			<p class="muted small" style="margin:0">{viewingRecipe.description}</p>
		{/if}

		{#if viewingRecipe.notes}
			<div class="recipe-note-preview">
				💡 <strong>Fürs nächste Mal:</strong> {viewingRecipe.notes}
			</div>
		{/if}

		<!-- Quick Action Bar in Detail View -->
		<div class="detail-action-bar">
			<button class="primary sm pill-btn" onclick={() => openIngredientModal(viewingRecipe!, servingRatio)}>
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<circle cx="9" cy="21" r="1" />
					<circle cx="20" cy="21" r="1" />
					<path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
				</svg>
				<span>Zutaten {viewingServings !== (viewingRecipe.servings || 4) ? `(${viewingServings} P.)` : ''}</span>
			</button>
			<button class="sm pill-btn" onclick={() => openPlanModal(viewingRecipe!)}>
				📅 Einplanen
			</button>
			<button class="sm pill-btn" onclick={() => markCooked(viewingRecipe!.id)}>
				✓ Gekocht
			</button>
			<button class="sm pill-btn" onclick={() => openEdit(viewingRecipe!)}>
				✎ Bearbeiten
			</button>
		</div>

		{#if viewingRecipe.ingredients.length}
			<div class="detail-section">
				<h3>Zutaten {#if viewingServings !== (viewingRecipe.servings || 4)}<span class="muted small">({viewingServings} Portionen)</span>{/if}</h3>
				<ul class="detail-ingredients">
					{#each viewingRecipe.ingredients as ing}
						{@const scaledQty = scaleQuantity(ing.qty, servingRatio)}
						<li>
							<span class="ing-name">{ing.name}</span>
							{#if scaledQty}<span class="qty" class:qty-scaled={viewingServings !== (viewingRecipe.servings || 4)}>{scaledQty}</span>{/if}
						</li>
					{/each}
				</ul>
			</div>
		{/if}

		{#if viewingRecipe.instructions.filter((s) => s.trim()).length}
			<div class="detail-section">
				<h3>Zubereitung</h3>
				<ol class="detail-steps">
					{#each viewingRecipe.instructions.filter((s) => s.trim()) as step}
						<li>{step}</li>
					{/each}
				</ol>
			</div>
		{/if}

		{#if viewingRecipe.sourceUrl}
			<p class="small muted">
				Quelle: <a href={viewingRecipe.sourceUrl} target="_blank" rel="noopener noreferrer">{viewingRecipe.sourceUrl}</a>
			</p>
		{/if}
	</div>
{/if}

<!-- Modal: Link Import -->
{#if showImportModal}
	<div class="sheet-backdrop" role="presentation" onclick={() => (showImportModal = false)}></div>
	<div class="sheet stack">
		<div class="sheet-handle"></div>
		<h2>🌐 Rezept per Link importieren</h2>
		<p class="muted small">Füge den Link zu einem Rezept (Chefkoch, Food-Blog etc.) ein. Zutaten und Zubereitung werden automatisch extrahiert.</p>
		<input
			type="url"
			bind:value={importUrl}
			placeholder="https://…"
			required
		/>
		{#if importError}
			<p class="error">{importError}</p>
		{/if}
		<div class="row">
			<button type="button" onclick={() => (showImportModal = false)}>Abbrechen</button>
			<button class="primary" onclick={handleImportUrl} disabled={importing || !importUrl.trim()}>
				{importing ? 'Lese Rezept …' : 'Importieren'}
			</button>
		</div>
	</div>
{/if}



<!-- Modal: Freitext / Sprache beschreiben -->
{#if showTextModal}
	<div class="sheet-backdrop" role="presentation" onclick={() => (showTextModal = false)}></div>
	<div class="sheet stack">
		<div class="sheet-handle"></div>
		<div class="sheet-header">
			<h2>🎤 Rezept einsprechen oder beschreiben</h2>
			<button type="button" class="close-btn" onclick={() => (showTextModal = false)}>✕</button>
		</div>
		<p class="muted small">
			Erzähl einfach frei Schnauze, was in dein Gericht gehört und wie du es zubereitest – die KI erkennt Zutaten, Mengen und Schritte automatisch.
		</p>

		<div class="voice-textarea-wrapper">
			<textarea
				bind:value={textInput}
				rows="6"
				placeholder="z. B. Für unser Thai-Curry brate ich erst rote Currypaste an, lösche mit 400ml Kokosmilch ab …"
			></textarea>
			<button
				type="button"
				class="dictate-btn"
				class:recording={dictating || recordingAudio}
				onclick={toggleDictate}
				title={dictating || recordingAudio ? 'Aufnahme beenden' : 'Diktieren starten'}
				aria-label={dictating || recordingAudio ? 'Aufnahme beenden' : 'Diktieren starten'}
			>
				{dictating || recordingAudio ? '⏹' : '🎤'}
			</button>
		</div>

		{#if dictating || recordingAudio}
			<p class="dictate-status">
				<span class="pulsing-dot"></span> Ich höre zu ... (Zum Beenden ⏹ drücken)
			</p>
		{/if}

		<div class="row">
			<button type="button" onclick={() => (showTextModal = false)}>Abbrechen</button>
			<button class="primary" onclick={handleParseText} disabled={parsingText || !textInput.trim()}>
				{parsingText ? 'Strukturiere Rezept …' : 'Rezept erstellen'}
			</button>
		</div>
	</div>
{/if}



<!-- Modal: Zutaten eines einzelnen Rezepts auf Einkaufsliste übernehmen -->
{#if ingredientModalRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => (ingredientModalRecipe = null)}></div>
	<div class="sheet stack">
		<div class="sheet-handle"></div>
		<h2>🛒 Zutaten für „{ingredientModalRecipe.title}“</h2>
		<p class="muted small">
			Wähle aus, was auf die Einkaufsliste soll
			{#if ingredientModalFactor !== 1}
				(für {Math.round((ingredientModalRecipe.servings || 4) * ingredientModalFactor)} Portionen angepasst)
			{/if}:
		</p>
		<div class="ingredient-checklist">
			{#each ingredientModalRecipe.ingredients as ing, idx}
				{@const scaledQty = scaleQuantity(ing.qty, ingredientModalFactor)}
				<label class="checkbox-label">
					<input type="checkbox" bind:checked={selectedIngredients[idx]} />
					<span><strong>{scaledQty ? `${scaledQty} ` : ''}</strong>{ing.name}</span>
				</label>
			{/each}
		</div>
		<div class="row">
			<button type="button" onclick={() => (ingredientModalRecipe = null)}>Abbrechen</button>
			<button class="primary" onclick={pushIngredientsToList}>Auf Einkaufsliste (+)</button>
		</div>
	</div>
{/if}



<!-- Modal: Rezept im Wochenplan einplanen (Visuelle Tages-Auswahl) -->
{#if planModalRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => (planModalRecipe = null)}></div>
	<div class="sheet stack">
		<div class="sheet-handle"></div>
		<div class="sheet-header">
			<div class="sheet-title-col">
				<h2>„{planModalRecipe.title}“ einplanen</h2>
				<button
					type="button"
					class="link-btn small text-left"
					onclick={() => {
						const rec = planModalRecipe;
						planModalRecipe = null;
						if (rec) viewingRecipe = rec;
					}}
				>
					📖 Rezept ansehen
				</button>
			</div>
			<button type="button" class="close-btn" onclick={() => (planModalRecipe = null)}>✕</button>
		</div>

		<div class="plan-day-picker-list">
			{#each upcomingPlanDays as dStr (dStr)}
				{@const h = formatDayHeader(dStr)}
				{@const dayMeals = entriesByDate[dStr] || []}
				<button
					type="button"
					class="plan-day-option"
					class:free={dayMeals.length === 0}
					onclick={() => addToMealPlanForDate(dStr)}
				>
					<div class="plan-day-left">
						<strong>{h.label}</strong>
						<span class="muted small">{h.sub}</span>
					</div>
					<div class="plan-day-right">
						{#if dayMeals.length === 0}
							<span class="free-badge">Frei</span>
						{:else}
							<span class="occupied-text muted small">
								{dayMeals.map((m) => m.title).join(', ')}
							</span>
						{/if}
						<span class="plan-add-plus">+</span>
					</div>
				</button>
			{/each}
		</div>

		<div class="custom-date-plan-row">
			<input type="date" bind:value={planDate} aria-label="Anderes Datum wählen" />
			<button type="button" class="sm" onclick={() => addToMealPlanForDate(planDate)}>
				Datum wählen
			</button>
		</div>
	</div>
{/if}



<!-- Modal / Sheet: Rezept bearbeiten -->
{#if editingRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => { editingRecipe = null; pendingMealPlanLink = null; }}></div>
	<form class="sheet stack recipe-editor" onsubmit={saveRecipeForm}>
		<div class="sheet-handle"></div>
		<div class="sheet-header">
			<h2>{isNewRecipe ? 'Neues Rezept' : 'Rezept bearbeiten'}</h2>
			<div style="display: flex; align-items: center; gap: 0.5rem;">
				<button type="button" class="sm pill-btn" onclick={triggerPhotoUpload} disabled={uploadingPhoto} title="Screenshots oder Fotos scannen">
					📷 {uploadingPhoto ? 'Lese …' : 'Screenshots scannen'}
				</button>
				{#if !isNewRecipe && editingRecipe.id}
					<button type="button" class="danger-link" onclick={() => deleteRecipe(editingRecipe!.id)}>Löschen</button>
				{/if}
			</div>
		</div>

		<label>
			Titel des Gerichts
			<input bind:value={editingRecipe.title} required placeholder="Titel" />
		</label>

		<div class="form-row-2">
			<label>
				Portionen
				<input type="number" min="1" max="20" bind:value={editingRecipe.servings} placeholder="4" />
			</label>
			<label>
				Zeit (Min.)
				<input type="number" min="0" step="5" bind:value={editingRecipe.prepTimeMinutes} placeholder="30" />
			</label>
		</div>

		<label>
			Kurzbeschreibung
			<input bind:value={editingRecipe.description} placeholder="Kurze Beschreibung" />
		</label>

		<!-- Zutaten -->
		<div class="editor-section">
			<div class="section-head">
				<strong>Zutaten</strong>
				<button type="button" class="sm pill-btn" onclick={addIngredientRow}>+ Zutat</button>
			</div>
			<div class="ingredient-rows">
				{#each editingRecipe.ingredients as ing, i}
					<div class="ingredient-input-row">
						<input class="qty-input" bind:value={ing.qty} placeholder="Menge" />
						<input class="name-input" bind:value={ing.name} placeholder="Zutat" required />
						<button type="button" class="remove-btn" onclick={() => removeIngredientRow(i)}>✕</button>
					</div>
				{/each}
			</div>
		</div>

		<!-- Schritte -->
		<div class="editor-section">
			<div class="section-head">
				<strong>Zubereitungsschritte</strong>
				<button type="button" class="sm pill-btn" onclick={addInstructionRow}>+ Schritt</button>
			</div>
			<div class="instruction-rows">
				{#each editingRecipe.instructions as step, i}
					<div class="instruction-input-row">
						<span class="step-num">{i + 1}.</span>
						<textarea bind:value={editingRecipe.instructions[i]} rows="2" placeholder="Zubereitungsschritt"></textarea>
						<button type="button" class="remove-btn" onclick={() => removeInstructionRow(i)}>✕</button>
					</div>
				{/each}
			</div>
		</div>

		<label class="notes-box">
			<span>💡 <strong>Notiz für das nächste Mal</strong></span>
			<textarea
				bind:value={editingRecipe.notes}
				rows="2"
				placeholder="z. B. Weniger scharf, mehr Sauce …"
			></textarea>
		</label>

		<div class="row">
			<button type="button" onclick={() => { editingRecipe = null; pendingMealPlanLink = null; }}>Abbrechen</button>
			<button class="primary" type="submit">Speichern</button>
		</div>
	</form>
{/if}
