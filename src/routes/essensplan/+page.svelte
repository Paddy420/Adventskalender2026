<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import { normalizeName } from '#lib/categories.ts';
	import AppTabs from '#lib/client/AppTabs.svelte';
	import { getListStore, mergeQuantities } from '#lib/client/list.svelte.ts';
	import type { MealPlanEntry } from '#lib/types.ts';

	let { data }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	const store = getListStore(data.user.id);
	onMount(() => {
		store.start();
		const unsub = store.onRemoteChange(() => {
			void reloadPlan();
		});
		return () => unsub();
	});

	// svelte-ignore state_referenced_locally
	let entries = $state<MealPlanEntry[]>(data.entries);
	// svelte-ignore state_referenced_locally
	let startDate = $state(data.start);
	const daysCount = 10;
	// svelte-ignore state_referenced_locally
	let suggestions = $state(data.suggestions);

	type PlanRecipe = {
		id: string;
		title: string;
		prepTime: number | null;
		tags: string[];
		lastCookedAt: number | null;
	};

	// svelte-ignore state_referenced_locally
	let recipes = $state<PlanRecipe[]>(data.recipes);

	let toast = $state<string | null>(null);
	let toastTimer: ReturnType<typeof setTimeout>;

	function showToast(msg: string) {
		clearTimeout(toastTimer);
		toast = msg;
		toastTimer = setTimeout(() => (toast = null), 4000);
	}

	// Modals
	let showEntryModal = $state(false);
	let entryMode = $state<'recipe' | 'freetext'>('recipe');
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

	// Dish / Recipe Picker Modal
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

	function setEntryMode(mode: 'recipe' | 'freetext') {
		entryMode = mode;
		if (mode === 'freetext') {
			if (editingEntry) {
				editingEntry.recipeId = '';
			}
		} else {
			if (editingEntry && !editingEntry.recipeId && editingEntry.title) {
				const match = recipes.find((r) => r.title.toLowerCase() === editingEntry!.title.toLowerCase());
				if (match) {
					editingEntry.recipeId = match.id;
					editingEntry.title = match.title;
				}
			}
		}
	}

	function selectRecipe(recipe: PlanRecipe) {
		if (editingEntry) {
			editingEntry.recipeId = recipe.id;
			editingEntry.title = recipe.title;
			entryMode = 'recipe';
		}
		closeDishPicker();
	}

	function selectFreitext(text: string) {
		const trimmed = text.trim();
		if (!trimmed) return;
		if (editingEntry) {
			editingEntry.recipeId = '';
			editingEntry.title = trimmed;
			entryMode = 'freetext';
		}
		closeDishPicker();
	}

	function clearDishSelection() {
		if (editingEntry) {
			editingEntry.recipeId = '';
			editingEntry.title = '';
		}
	}

	function handleDishSearchKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			const q = dishSearchQuery.trim();
			if (!q) return;
			const exact = filteredRecipesForPicker.find((r) => r.title.toLowerCase() === q.toLowerCase());
			if (exact) {
				selectRecipe(exact);
				return;
			}
			if (filteredRecipesForPicker.length === 1) {
				selectRecipe(filteredRecipesForPicker[0]);
				return;
			}
			selectFreitext(q);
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
		const days = Math.round((Date.now() - ts) / 86400_000);
		if (days === 0) return 'Heute gekocht';
		if (days === 1) return 'Gestern gekocht';
		if (days < 7) return `Vor ${days} Tagen`;
		if (days < 30) {
			const w = Math.round(days / 7);
			return `Vor ${w} ${w === 1 ? 'Woche' : 'Wochen'}`;
		}
		if (days < 365) {
			const m = Math.round(days / 30);
			return `Vor ${m} ${m === 1 ? 'Monat' : 'Monaten'}`;
		}
		return 'Vor über 1 Jahr';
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

	// Datums-Helfer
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
		else {
			const weekday = date.toLocaleDateString('de-DE', { weekday: 'short' });
			label = weekday;
		}

		const sub = date.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
		return { label, sub, isToday: diffDays === 0, isPast: diffDays < 0 };
	}

	const displayDates = $derived.by(() => {
		const dates: string[] = [];
		for (let i = 0; i < daysCount; i++) {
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

	async function reloadPlan() {
		try {
			const [resPlan, resRec] = await Promise.all([
				fetch(`/api/mealplan?start=${startDate}&days=${daysCount}`),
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
					recipes = jsonRec.recipes.map((r: any) => ({
						id: r.id,
						title: r.title,
						prepTime: r.prepTimeMinutes,
						tags: r.tags || [],
						lastCookedAt: r.lastCookedAt
					}));
				}
			}
		} catch {
			/* fallback */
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
		entryMode = presetRecipeId ? 'recipe' : 'recipe';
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
		entryMode = e.recipeId ? 'recipe' : 'freetext';
		showEntryModal = true;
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
				await reloadPlan();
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
				await reloadPlan();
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

	async function saveEntryDirect(payload: Partial<MealPlanEntry> & { dateStr: string; title: string }) {
		await mutatePlan(payload, 'POST', '/api/mealplan', 'Gespeichert', 'Fehler beim Speichern');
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
			showToast(entryMode === 'recipe' ? 'Bitte wähle ein Rezept aus' : 'Bitte gib einen Gerichtsnamen ein');
			if (entryMode === 'recipe') {
				openDishPicker();
			}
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

	async function toggleCooked(entry: MealPlanEntry) {
		const next = !entry.cooked;
		const ok = await mutatePlan(
			{ action: 'set-cooked', id: entry.id, cooked: next },
			'POST',
			'/api/mealplan',
			next ? '✓ Gekocht' : 'Nicht gekocht',
			'Fehler beim Aktualisieren'
		);
		if (!ok) return;
		entry.cooked = next;

		// Feedback anbieten falls Rezept verknüpft
		if (next && entry.recipeId) {
			const r = await fetch(`/api/recipes?id=${entry.recipeId}`).then((res) => res.json()).catch(() => null);
			if (r) {
				feedbackRecipe = { id: r.id, title: r.title, notes: r.notes || '' };
				showFeedbackModal = true;
			}
		}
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
	}

	// --- Alle Zutaten auf Einkaufsliste sammeln ---
	function collectIngredientsForPeriod() {
		const map = new Map<string, { name: string; qty: string; category?: string; selected: boolean }>();
		for (const d of displayDates) {
			const list = entriesByDate[d] || [];
			for (const entry of list) {
				if (entry.isSkipped || entry.isLeftover) continue;
				if (entry.recipe && entry.recipe.ingredients) {
					for (const i of entry.recipe.ingredients) {
						const norm = normalizeName(i.name);
						if (!norm) continue;
						const existing = map.get(norm);
						if (existing) {
							existing.qty = mergeQuantities(existing.qty, i.qty || '');
						} else {
							map.set(norm, {
								name: i.name,
								qty: i.qty || '',
								category: i.category,
								selected: true
							});
						}
					}
				}
			}
		}

		const ings = Array.from(map.values());
		if (!ings.length) {
			showToast('Keine Rezepte mit Zutaten gefunden.');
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
</script>

<svelte:head><title>Essensplan · Haushaltsplaner</title></svelte:head>

<main class="page stack">
	<header class="topbar">
		<h1>Wochenplan</h1>
		<button class="primary sm" onclick={collectIngredientsForPeriod} title="Zutaten auf Einkaufsliste setzen">
			<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<circle cx="9" cy="21" r="1" />
				<circle cx="20" cy="21" r="1" />
				<path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
			</svg>
			<span>Zutaten</span>
		</button>
	</header>

	<AppTabs dueCount={store.dueSuggestions.length} />

	<!-- Vorschläge: Lange nicht gekocht -->
	{#if suggestions.length}
		<section class="card stack suggestion-box">
			<div class="sugg-header">
				<span>💡 <strong>Idee:</strong></span>
				<a href="/rezepte?sort=last_cooked" class="small muted">Alle ›</a>
			</div>
			<div class="sugg-chips">
				{#each suggestions as s}
					<button class="sugg-chip" onclick={() => openNewForDate(startDate, s.id)}>
						+ {s.title}
					</button>
				{/each}
			</div>
		</section>
	{/if}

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
									class="meal-check"
									class:checked={entry.cooked}
									onclick={() => toggleCooked(entry)}
									aria-label={entry.cooked ? 'Als noch nicht gekocht markieren' : 'Als gekocht markieren'}
								>
									{entry.cooked ? '✓' : '○'}
								</button>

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
</main>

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
			<div class="skipped-section">
				<label>
					Grund / Was ist geplant? (optional)
					<input
						bind:value={editingEntry.title}
						placeholder="z. B. Reste verwerten, Restaurant, Einladung ..."
					/>
				</label>
				<div class="quick-chips">
					<button type="button" class="quick-chip" onclick={() => { if (editingEntry) editingEntry.title = 'Reste verwerten'; }}>
						🍱 Reste verwerten
					</button>
					<button type="button" class="quick-chip" onclick={() => { if (editingEntry) editingEntry.title = 'Auswärts essen / Restaurant'; }}>
						🍽️ Restaurant
					</button>
					<button type="button" class="quick-chip" onclick={() => { if (editingEntry) editingEntry.title = 'Bestellen / Fastfood'; }}>
						🍕 Bestellen
					</button>
					<button type="button" class="quick-chip" onclick={() => { if (editingEntry) editingEntry.title = 'Eingeladen'; }}>
						👥 Einladung
					</button>
					<button type="button" class="quick-chip" onclick={() => { if (editingEntry) editingEntry.title = 'Kalt / Brotzeit'; }}>
						🥪 Brotzeit
					</button>
				</div>
			</div>
		{:else}
			<div class="dish-selection-group">
				<div class="mode-tabs" role="tablist">
					<button
						type="button"
						role="tab"
						aria-selected={entryMode === 'recipe'}
						class="mode-tab-btn"
						class:active={entryMode === 'recipe'}
						onclick={() => setEntryMode('recipe')}
					>
						📖 Aus Rezepten wählen
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={entryMode === 'freetext'}
						class="mode-tab-btn"
						class:active={entryMode === 'freetext'}
						onclick={() => setEntryMode('freetext')}
					>
						✏️ Eigenes Gericht (Freitext)
					</button>
				</div>

				{#if entryMode === 'recipe'}
					{#if editingEntry.recipeId}
						{@const currentRecipeId = editingEntry.recipeId}
						{@const selectedRecipe = currentRecipeId ? recipes.find((r) => r.id === currentRecipeId) : null}
						<div class="selected-dish-card is-recipe">
							<div class="dish-icon">📖</div>
							<div class="dish-info">
								<div class="dish-title-badge">
									<strong>{editingEntry.title}</strong>
									<span class="type-pill recipe-pill">Rezept</span>
								</div>
								<div class="dish-meta">
									{#if selectedRecipe?.prepTime}
										<span>⏱ {selectedRecipe.prepTime} Min.</span>
									{/if}
									{#if selectedRecipe?.tags && selectedRecipe.tags.length}
										<span>• {selectedRecipe.tags.slice(0, 3).join(', ')}</span>
									{/if}
									<span>• Zutaten autom. verknüpft</span>
								</div>
							</div>
							<div class="dish-card-actions">
								<button
									type="button"
									class="ghost-btn"
									onclick={() => openDishPicker()}
									title="Anderes Rezept wählen"
								>
									Ändern
								</button>
								<button
									type="button"
									class="ghost-btn danger"
									onclick={clearDishSelection}
									title="Auswahl aufheben"
								>
									✕
								</button>
							</div>
						</div>
					{:else}
						<button
							type="button"
							class="dish-picker-trigger"
							onclick={() => openDishPicker()}
						>
							<div class="trigger-icon">🔍</div>
							<div class="trigger-text">
								<strong>Rezept aus {recipes.length} Rezepten wählen …</strong>
								<span class="muted small">Volltextsuche, Schlagwörter und Zubereitungszeit</span>
							</div>
							<span class="trigger-arrow">›</span>
						</button>
					{/if}
				{:else}
					<div class="freetext-input-group">
						<label>
							Name des Gerichts
							<input
								bind:value={editingEntry.title}
								placeholder="z. B. Döner holen, Pizza bestellen, Bratkartoffeln ..."
							/>
						</label>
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

		<!-- Suchleiste mit Lupe und Clear-Button -->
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

		<!-- Tag-Filterleiste -->
		{#if dishPickerTags.length > 0}
			<div class="category-chips dish-tag-chips">
				<button
					type="button"
					class="chip"
					class:active={dishSelectedTag === 'all'}
					onclick={() => (dishSelectedTag = 'all')}
				>
					Alle ({recipes.length})
				</button>
				{#each dishPickerTags as tag}
					{@const count = recipes.filter((r) => Array.isArray(r.tags) && r.tags.includes(tag)).length}
					<button
						type="button"
						class="chip"
						class:active={dishSelectedTag === tag}
						onclick={() => (dishSelectedTag = tag)}
					>
						{tag} ({count})
					</button>
				{/each}
			</div>
		{/if}

		<!-- Scrollbarer Bereich für Rezeptliste -->
		<div class="dish-picker-list">
			<div class="recipe-results-header">
				<span class="muted small">
					{filteredRecipesForPicker.length} Rezept{filteredRecipesForPicker.length === 1 ? '' : 'e'}
					{#if dishSelectedTag !== 'all'} · Schlagwort „{dishSelectedTag}“{/if}
				</span>
			</div>

			{#if filteredRecipesForPicker.length === 0}
				<div class="picker-empty-state">
					<p class="muted">
						{dishSearchQuery.trim() ? `Kein Rezept für „${dishSearchQuery.trim()}“ gefunden.` : 'Keine Rezepte vorhanden.'}
					</p>
					{#if dishSearchQuery.trim().length > 0}
						<button
							type="button"
							class="primary sm"
							onclick={() => selectFreitext(dishSearchQuery)}
						>
							✏️ „{dishSearchQuery.trim()}“ als Freitext übernehmen
						</button>
					{/if}
				</div>
			{:else}
				<div class="dish-recipe-items">
					{#each filteredRecipesForPicker as r (r.id)}
						<button
							type="button"
							class="dish-recipe-item"
							class:selected={editingEntry?.recipeId === r.id}
							onclick={() => selectRecipe(r)}
						>
							<div class="dish-item-main">
								<div class="dish-item-title-row">
									<strong class="dish-item-title">{r.title}</strong>
									{#if r.prepTime}
										<span class="time-badge">⏱ {r.prepTime}m</span>
									{/if}
								</div>
								<div class="dish-item-meta">
									{#if r.tags && r.tags.length}
										<span class="dish-item-tags">{r.tags.slice(0, 3).join(' · ')}</span>
										<span>•</span>
									{/if}
									<span class="dish-item-cooked">{formatLastCooked(r.lastCookedAt)}</span>
								</div>
							</div>
							<div class="dish-item-action">
								{#if editingEntry?.recipeId === r.id}
									<span class="selected-check">✓</span>
								{:else}
									<span class="muted">›</span>
								{/if}
							</div>
						</button>
					{/each}
				</div>

				{#if dishSearchQuery.trim().length > 0}
					<div class="picker-freitext-bottom">
						<button
							type="button"
							class="picker-freitext-link"
							onclick={() => selectFreitext(dishSearchQuery)}
						>
							✏️ „{dishSearchQuery.trim()}“ stattdessen als Freitext eintragen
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

{#if toast}
	<div class="toast" role="status">
		<span>{toast}</span>
	</div>
{/if}
