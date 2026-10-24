<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import { getListStore } from '#lib/client/list.svelte.ts';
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

	let openDayMenuDate = $state<string | null>(null);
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

	function skipDay(dateStr: string) {
		saveEntryDirect({
			dateStr,
			title: 'Auswärts / Kein Kochen',
			recipeId: null,
			isSkipped: true,
			mealType: 'dinner'
		});
	}

	async function shiftPlan(
		fromDateStr: string,
		deltaDays: number,
		insertEntry?: {
			title?: string;
			recipeId?: string | null;
			isLeftover?: boolean;
			isSkipped?: boolean;
			mealType?: 'dinner' | 'lunch' | 'any';
		},
		successMsg = 'Plan angepasst!'
	) {
		try {
			const res = await fetch('/api/mealplan', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					action: 'shift',
					fromDateStr,
					deltaDays,
					insertEntry
				})
			});
			if (res.ok) {
				showToast(successMsg);
				await reloadPlan();
			} else {
				showToast('Fehler beim Verschieben');
			}
		} catch {
			showToast('Fehler beim Verschieben');
		}
	}

	async function moveMeal(id: string, targetDateStr: string) {
		try {
			const res = await fetch('/api/mealplan', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					action: 'move',
					id,
					targetDateStr
				})
			});
			if (res.ok) {
				const header = formatDayHeader(targetDateStr);
				showToast(`Verschoben nach: ${header.label} (${header.sub})`);
				await reloadPlan();
			} else {
				showToast('Fehler beim Verschieben');
			}
		} catch {
			showToast('Fehler beim Verschieben');
		}
	}

	function pushMealNextDay(entry: MealPlanEntry) {
		const nextDate = addDaysToStr(entry.dateStr, 1);
		moveMeal(entry.id, nextDate);
	}

	function insertLeftovers(dateStr: string) {
		const prevDateStr = addDaysToStr(dateStr, -1);
		const yesterdayMeals = entries.filter((e) => e.dateStr === prevDateStr && !e.isSkipped);
		let title = '🍲 Reste';
		let recipeId: string | null = null;
		if (yesterdayMeals.length > 0) {
			const lastDish = yesterdayMeals[yesterdayMeals.length - 1];
			title = `🍲 Reste von ${lastDish.title}`;
			recipeId = lastDish.recipeId || null;
		} else {
			const priorMeals = entries
				.filter((e) => e.dateStr < dateStr && !e.isSkipped)
				.sort((a, b) => b.dateStr.localeCompare(a.dateStr));
			if (priorMeals.length > 0) {
				title = `🍲 Reste von ${priorMeals[0].title}`;
				recipeId = priorMeals[0].recipeId || null;
			}
		}

		shiftPlan(
			dateStr,
			1,
			{
				title,
				recipeId,
				isLeftover: true,
				mealType: 'dinner'
			},
			'🍲 Reste eingeschoben – Folgetage um 1 Tag nach hinten verschoben!'
		);
	}

	function insertSkipDay(dateStr: string) {
		shiftPlan(
			dateStr,
			1,
			{
				title: 'Auswärts / Kein Kochen',
				isSkipped: true,
				mealType: 'dinner'
			},
			'🚶 Pause eingeschoben – Folgetage um 1 Tag nach hinten verschoben!'
		);
	}

	function shiftFromDate(dateStr: string, deltaDays: number) {
		const dir = deltaDays > 0 ? '+1 Tag nach hinten' : '-1 Tag nach vorne';
		shiftPlan(dateStr, deltaDays, undefined, `Alle Gerichte ab ${formatDayHeader(dateStr).label} um ${dir} verschoben!`);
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

	async function saveEntryDirect(payload: Partial<MealPlanEntry> & { dateStr: string; title: string }) {
		try {
			const res = await fetch('/api/mealplan', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(payload)
			});
			if (res.ok) {
				showToast('Gespeichert');
				await reloadPlan();
			}
		} catch {
			showToast('Fehler beim Speichern');
		}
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

		await saveEntryDirect({
			...editingEntry,
			title
		});
		showEntryModal = false;
		editingEntry = null;
	}

	async function deleteEntry(id: string) {
		try {
			await fetch(`/api/mealplan?id=${id}`, { method: 'DELETE' });
			showToast('Eintrag gelöscht');
			await reloadPlan();
		} catch {
			showToast('Fehler beim Löschen');
		}
	}

	async function toggleCooked(entry: MealPlanEntry) {
		const next = !entry.cooked;
		await fetch('/api/mealplan', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'set-cooked', id: entry.id, cooked: next })
		});
		entry.cooked = next;
		showToast(next ? '✓ Als gekocht markiert' : 'Nicht gekocht');

		// Falls verknüpftes Rezept: Möglichkeit für Feedback/Notizen anbieten
		if (next && entry.recipeId) {
			const r = await fetch(`/api/recipes?id=${entry.recipeId}`).then((res) => res.json()).catch(() => null);
			if (r) {
				feedbackRecipe = { id: r.id, title: r.title, notes: r.notes || '' };
				showFeedbackModal = true;
			}
		}
		await reloadPlan();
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
		const ings: { name: string; qty: string; category?: string; selected: boolean }[] = [];
		for (const d of displayDates) {
			const list = entriesByDate[d] || [];
			for (const entry of list) {
				if (entry.recipe && entry.recipe.ingredients) {
					for (const i of entry.recipe.ingredients) {
						ings.push({
							name: i.name,
							qty: i.qty || '',
							category: i.category,
							selected: true
						});
					}
				}
			}
		}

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

	<nav class="app-tabs">
		<a href="/" class="tab">🛒 Einkauf</a>
		<a href="/regelmaessig" class="tab">🔄 Regelmäßig</a>
		<a href="/rezepte" class="tab">📖 Rezepte</a>
		<a href="/essensplan" class="tab active">📅 Essensplan</a>
		<a href="/einstellungen" class="tab">⚙️ Optionen</a>
	</nav>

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
						<button
							class="sm leftover-btn"
							onclick={() => insertLeftovers(dateStr)}
							title="Reste einschieben (alles ab hier +1 Tag nach hinten)"
						>
							🍲 Reste (+1)
						</button>
						<div class="menu-container">
							<button
								class="sm icon-only-btn text-btn"
								onclick={() => (openDayMenuDate = openDayMenuDate === dateStr ? null : dateStr)}
								title="Weitere Aktionen für diesen Tag"
								aria-label="Weitere Optionen"
							>
								⋯
							</button>
							{#if openDayMenuDate === dateStr}
								<div class="menu-backdrop" role="presentation" onclick={() => (openDayMenuDate = null)}></div>
								<div class="day-actions-dropdown">
									<button
										onclick={() => {
											openDayMenuDate = null;
											insertSkipDay(dateStr);
										}}
									>
										🚶 Pause einschieben (+1 Tag)
									</button>
									<button
										onclick={() => {
											openDayMenuDate = null;
											shiftFromDate(dateStr, 1);
										}}
									>
										⏩ Alles ab hier +1 Tag
									</button>
									<button
										onclick={() => {
											openDayMenuDate = null;
											shiftFromDate(dateStr, -1);
										}}
									>
										⏪ Alles ab hier -1 Tag
									</button>
								</div>
							{/if}
						</div>
					</div>
				</div>

				{#if dayEntries.length === 0}
					<div class="day-empty">
						<span class="muted small">Noch nichts geplant</span>
					</div>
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
								<div class="drag-handle" title="Ziehen zum Verschieben auf einen anderen Tag" aria-label="Ziehen">
									⠿
								</div>

								<button
									class="meal-check"
									class:checked={entry.cooked}
									onclick={() => toggleCooked(entry)}
									title={entry.cooked ? 'Als noch nicht gekocht markieren' : 'Als gekocht markieren'}
								>
									{entry.cooked ? '✓' : '○'}
								</button>

								<div class="meal-body" onclick={() => openEditEntry(entry)} role="button" tabindex="0" onkeydown={(e) => e.key === 'Enter' && openEditEntry(entry)}>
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
								</div>

								<div class="meal-actions">
									<button
										class="btn-sm shift-one-btn"
										onclick={() => pushMealNextDay(entry)}
										title="Um 1 Tag nach hinten verschieben (+1 Tag)"
									>
										→
									</button>
									<button class="btn-sm" onclick={() => openEditEntry(entry)} title="Bearbeiten">✎</button>
									<button class="btn-sm danger" onclick={() => deleteEntry(entry.id)} title="Löschen">✕</button>
								</div>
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
		<h2>{editingEntry.id ? 'Mahlzeit anpassen' : 'Essen einplanen'}</h2>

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

		<div class="row">
			<button type="button" onclick={() => (showEntryModal = false)}>Abbrechen</button>
			<button class="primary" type="submit">Speichern</button>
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
