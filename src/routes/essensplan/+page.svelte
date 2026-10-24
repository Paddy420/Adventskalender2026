<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import { normalizeName } from '#lib/categories.ts';
	import AppTabs from '#lib/client/AppTabs.svelte';
	import { getListStore, mergeQuantities } from '#lib/client/list.svelte.ts';
	import type { MealPlanEntry, RecipeIngredient } from '#lib/types.ts';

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
	// svelte-ignore state_referenced_locally
	let daysCount = $state(data.days);
	// svelte-ignore state_referenced_locally
	let suggestions = $state(data.suggestions);

	let toast = $state<string | null>(null);
	let toastTimer: ReturnType<typeof setTimeout>;

	function showToast(msg: string) {
		clearTimeout(toastTimer);
		toast = msg;
		toastTimer = setTimeout(() => (toast = null), 4000);
	}

	// Modals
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

	function getDatesArray(start: string, count: number): string[] {
		const result: string[] = [];
		const [y, m, d] = start.split('-').map(Number);
		for (let i = 0; i < count; i++) {
			const cur = new Date(y, m - 1, d + i);
			const yr = cur.getFullYear();
			const mo = String(cur.getMonth() + 1).padStart(2, '0');
			const dy = String(cur.getDate()).padStart(2, '0');
			result.push(`${yr}-${mo}-${dy}`);
		}
		return result;
	}

	const displayDates = $derived(getDatesArray(startDate, daysCount));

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
			const res = await fetch(`/api/mealplan?start=${startDate}&days=${daysCount}`);
			if (res.ok) {
				const json = await res.json();
				entries = json.entries;
				suggestions = json.suggestions;
			}
		} catch {
			/* fallback */
		}
	}

	function openNewForDate(dateStr: string, presetRecipeId = '') {
		const rec = data.recipes.find((r) => r.id === presetRecipeId);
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
						? `Verschoben nach: ${header.label} (Folgetage +1 weitergerückt)`
						: `Verschoben nach: ${header.label}`;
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
		if (editingEntry.recipeId && !title) {
			const rec = data.recipes.find((r) => r.id === editingEntry!.recipeId);
			if (rec) title = rec.title;
		}
		if (editingEntry.isSkipped && !title) {
			title = 'Auswärts / Kein Kochen';
		}
		if (!title) title = 'Geplantes Essen';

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
			next ? '✓ Als gekocht markiert' : 'Nicht gekocht',
			'Fehler beim Aktualisieren'
		);
		if (!ok) return;
		entry.cooked = next;

		// Falls verknüpftes Rezept: Möglichkeit für Feedback/Notizen anbieten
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
		showToast('Notiz für das nächste Mal gespeichert!');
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
			showToast('Keine Rezepte mit Zutaten im gewählten Zeitraum gefunden.');
			return;
		}

		batchIngredients = ings;
		showBatchIngredientsModal = true;
	}

	function pushBatchIngredientsToList() {
		const toAdd = batchIngredients.filter((i) => i.selected);
		if (toAdd.length) {
			store.add(toAdd.map((i) => ({ name: i.name, qty: i.qty, category: i.category })));
			showToast(`${toAdd.length} Zutat${toAdd.length > 1 ? 'en' : ''} auf die Einkaufsliste gesetzt!`);
		}
		showBatchIngredientsModal = false;
	}

	function setQuickStart(daysOffset: number) {
		const today = new Date();
		today.setDate(today.getDate() + daysOffset);
		const yr = today.getFullYear();
		const mo = String(today.getMonth() + 1).padStart(2, '0');
		const dy = String(today.getDate()).padStart(2, '0');
		startDate = `${yr}-${mo}-${dy}`;
		reloadPlan();
	}
</script>

<svelte:head><title>Essensplan · Haushaltsplaner</title></svelte:head>

<main class="page stack">
	<header class="topbar">
		<h1>📅 Dynamischer Essensplan</h1>
		<button class="primary sm" onclick={collectIngredientsForPeriod} title="Zutaten der geplanten Gerichte auf die Einkaufsliste setzen">
			🛒 Zutaten → Liste
		</button>
	</header>

	<AppTabs dueCount={store.dueSuggestions.length} />

	<!-- Zeitraum-Auswahl -->
	<div class="card range-bar">
		<div class="quick-starts">
			<button class="chip" class:active={formatDayHeader(startDate).isToday} onclick={() => setQuickStart(0)}>Heute</button>
			<button class="chip" onclick={() => setQuickStart(1)}>Ab Morgen</button>
			<button class="chip" onclick={() => setQuickStart(2)}>Ab Übermorgen</button>
		</div>
		<div class="range-selects">
			<input type="date" bind:value={startDate} onchange={reloadPlan} aria-label="Startdatum" />
			<select bind:value={daysCount} onchange={reloadPlan} aria-label="Tage-Umfang">
				<option value={3}>3 Tage</option>
				<option value={5}>5 Tage</option>
				<option value={7}>7 Tage (Woche)</option>
				<option value={10}>10 Tage</option>
			</select>
		</div>
	</div>

	<!-- Vorschläge: Lange nicht gekocht -->
	{#if suggestions.length}
		<section class="card stack suggestion-box">
			<div class="sugg-header">
				<span>💡 <strong>Lange nicht gekocht</strong></span>
				<a href="/rezepte?sort=last_cooked" class="small muted">Alle anzeigen ›</a>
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
						<button class="sm icon-text-btn" onclick={() => openNewForDate(dateStr)}>+ Mahlzeit</button>
					</div>
				</div>

				{#if dayEntries.length === 0}
					<button type="button" class="day-empty" onclick={() => openNewForDate(dateStr)}>
						<span class="muted small">+ Mahlzeit planen</span>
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
									title="Ziehen zum Verschieben auf einen anderen Tag (Folgetage rücken automatisch nach)"
									aria-label="Ziehen"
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
									title={entry.cooked ? 'Als noch nicht gekocht markieren' : 'Als gekocht markieren'}
									aria-label={entry.cooked ? 'Als noch nicht gekocht markieren' : 'Als gekocht markieren'}
								>
									{entry.cooked ? '✓' : '○'}
								</button>

								<button
									type="button"
									class="meal-body text-left-btn"
									onclick={() => openEditEntry(entry)}
									title="Klicken zum Bearbeiten"
								>
									<div class="meal-title-row">
										<strong>{entry.title}</strong>
										{#if entry.isLeftover}
											<span class="tag-badge leftover">🍲 Reste</span>
										{/if}
										{#if entry.isSkipped}
											<span class="tag-badge skipped">🚶 Pause</span>
										{/if}
										{#if entry.mealType === 'lunch'}
											<span class="tag-badge lunch">Mittag</span>
										{/if}
									</div>
									{#if entry.note}
										<p class="meal-note muted small">📝 {entry.note}</p>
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

<!-- Modal: Mahlzeit einplanen / bearbeiten -->
{#if showEntryModal && editingEntry}
	<div class="sheet-backdrop" role="presentation" onclick={() => (showEntryModal = false)}></div>
	<form class="sheet stack" onsubmit={submitEntryForm}>
		<h2>{editingEntry.id ? 'Mahlzeit anpassen' : `${formatDayHeader(editingEntry.dateStr).label} (${formatDayHeader(editingEntry.dateStr).sub}) planen`}</h2>

		<label>
			Datum
			<input type="date" bind:value={editingEntry.dateStr} required />
		</label>

		<label>
			Rezept auswählen (optional)
			<select bind:value={editingEntry.recipeId}>
				<option value="">-- Kein Rezept (freier Eintrag) --</option>
				{#each data.recipes as r}
					<option value={r.id}>{r.title} {r.prepTime ? `(⏱ ${r.prepTime}m)` : ''}</option>
				{/each}
			</select>
		</label>

		<label>
			Name des Gerichts
			<input
				bind:value={editingEntry.title}
				placeholder="z. B. Döner holen, Nudeln mit Pesto oder aus Rezept übernommen"
			/>
		</label>

		<div class="form-row">
			<label>
				Mahlzeit
				<select bind:value={editingEntry.mealType}>
					<option value="dinner">Abendessen</option>
					<option value="lunch">Mittagessen</option>
					<option value="any">Beliebig</option>
				</select>
			</label>
		</div>

		<div class="checkbox-group">
			<label class="checkbox-label">
				<input type="checkbox" bind:checked={editingEntry.isLeftover} />
				<span>🍲 Für 2 Tage kochen / Reste vom Vortag</span>
			</label>
			<label class="checkbox-label">
				<input type="checkbox" bind:checked={editingEntry.isSkipped} />
				<span>🚶 Tag überspringen (Auswärts essen / Einladung)</span>
			</label>
		</div>

		<label>
			Notiz (optional)
			<input bind:value={editingEntry.note} placeholder="z. B. Patrick kocht, Besuch kommt um 19 Uhr" />
		</label>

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

<!-- Modal: Feedback / Notiz für nächstes Mal -->
{#if showFeedbackModal && feedbackRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => (showFeedbackModal = false)}></div>
	<div class="sheet stack">
		<h2>👨‍🍳 Wie war „{feedbackRecipe.title}“?</h2>
		<p class="muted small">Halte direkt fest, was beim nächsten Mal beachtet werden soll (z. B. weniger Salz, andere Beilage):</p>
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
		<p class="muted small">Folgende Zutaten wurden in den Rezepten des Zeitraums gefunden. Wähle aus, was auf die Liste soll:</p>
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
