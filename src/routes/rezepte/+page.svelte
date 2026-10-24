<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	import AppTabs from '#lib/client/AppTabs.svelte';
	import { getListStore } from '#lib/client/list.svelte.ts';
	import { dictateContinuous, dictationSupported, Recorder } from '#lib/client/voice.ts';
	import type { Recipe } from '#lib/types.ts';

	let { data }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	const store = getListStore(data.user.id);
	onMount(() => {
		store.start();
		const sortParam = page.url.searchParams.get('sort');
		if (sortParam === 'last_cooked' || sortParam === 'newest' || sortParam === 'title') {
			sortBy = sortParam;
		}
		const unsub = store.onRemoteChange(() => {
			void reloadRecipes();
		});
		return () => unsub();
	});

	// svelte-ignore state_referenced_locally
	let recipes = $state<Recipe[]>(data.recipes);
	let searchQuery = $state('');
	let selectedTag = $state('all');
	let sortBy = $state<'title' | 'last_cooked' | 'newest'>('title');

	const allTags = $derived.by(() => {
		const set = new Set<string>();
		for (const r of recipes) {
			for (const t of r.tags) set.add(t);
		}
		return Array.from(set).sort();
	});

	let toast = $state<string | null>(null);
	let toastTimer: ReturnType<typeof setTimeout>;

	function showToast(msg: string) {
		clearTimeout(toastTimer);
		toast = msg;
		toastTimer = setTimeout(() => (toast = null), 4000);
	}

	// Modals & Sheets
	let showAddMenu = $state(false);
	let viewingRecipe = $state<Recipe | null>(null);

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
			const data = await res.json();
			if (!res.ok) throw new Error(data.message || 'Konnte Audio nicht verarbeiten');

			showTextModal = false;
			textInput = '';
			openEdit(
				{
					id: '',
					householdId: '',
					title: data.recipe.title || 'Eingesprochenes Gericht',
					description: data.recipe.description || '',
					sourceUrl: '',
					servings: data.recipe.servings || 4,
					prepTimeMinutes: data.recipe.prepTimeMinutes || null,
					ingredients: data.recipe.ingredients || [],
					instructions: data.recipe.instructions || [],
					notes: '',
					tags: data.recipe.tags || [],
					lastCookedAt: null,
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

	let editingRecipe = $state<Recipe | null>(null);
	let isNewRecipe = $state(false);

	let ingredientModalRecipe = $state<Recipe | null>(null);
	let selectedIngredients = $state<Record<number, boolean>>({});

	let planModalRecipe = $state<Recipe | null>(null);
	let planDate = $state(new Date().toISOString().split('T')[0]);

	function formatLastCooked(ts: number | null): string {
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

	async function reloadRecipes() {
		try {
			const res = await fetch('/api/recipes');
			if (res.ok) {
				const json = await res.json();
				recipes = json.recipes;
				if (viewingRecipe) {
					viewingRecipe = recipes.find((r) => r.id === viewingRecipe!.id) ?? null;
				}
			}
		} catch {
			/* fallback */
		}
	}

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

		if (sortBy === 'title') {
			list = list.sort((a, b) => a.title.localeCompare(b.title, 'de'));
		} else if (sortBy === 'last_cooked') {
			list = list.sort((a, b) => {
				if (!a.lastCookedAt && !b.lastCookedAt) return 0;
				if (!a.lastCookedAt) return -1;
				if (!b.lastCookedAt) return 1;
				return a.lastCookedAt - b.lastCookedAt;
			});
		} else if (sortBy === 'newest') {
			list = list.sort((a, b) => b.createdAt - a.createdAt);
		}

		return list;
	});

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
			const data = await res.json();
			if (!res.ok) throw new Error(data.message || 'Import fehlgeschlagen');

			showImportModal = false;
			importUrl = '';
			openEdit(
				{
					id: '',
					householdId: '',
					title: data.recipe.title || 'Importiertes Rezept',
					description: data.recipe.description || '',
					sourceUrl: data.recipe.sourceUrl || '',
					servings: data.recipe.servings || 4,
					prepTimeMinutes: data.recipe.prepTimeMinutes || null,
					ingredients: data.recipe.ingredients || [],
					instructions: data.recipe.instructions || [],
					notes: '',
					tags: data.recipe.tags || [],
					lastCookedAt: null,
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
			const data = await res.json();
			if (!res.ok) throw new Error(data.message || 'Parsing fehlgeschlagen');

			showTextModal = false;
			textInput = '';
			openEdit(
				{
					id: '',
					householdId: '',
					title: data.recipe.title || 'Neues Gericht',
					description: data.recipe.description || '',
					sourceUrl: '',
					servings: data.recipe.servings || 4,
					prepTimeMinutes: data.recipe.prepTimeMinutes || null,
					ingredients: data.recipe.ingredients || [],
					instructions: data.recipe.instructions || [],
					notes: '',
					tags: data.recipe.tags || [],
					lastCookedAt: null,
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

	function openNew() {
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
			showToast(`Rezept „${editingRecipe.title}“ gespeichert`);
			editingRecipe = null;
			await reloadRecipes();
		} catch (e) {
			showToast((e as Error).message);
		}
	}

	async function deleteRecipe(id: string) {
		if (!confirm('Rezept wirklich löschen?')) return;
		try {
			await fetch(`/api/recipes?id=${id}`, { method: 'DELETE' });
			showToast('Rezept gelöscht');
			editingRecipe = null;
			viewingRecipe = null;
			await reloadRecipes();
		} catch {
			showToast('Löschen fehlgeschlagen');
		}
	}

	async function markCooked(id: string) {
		await fetch('/api/recipes', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'cooked', id })
		});
		showToast('Als heute gekocht markiert');
		await reloadRecipes();
	}

	function openIngredientModal(r: Recipe) {
		viewingRecipe = null;
		ingredientModalRecipe = r;
		const sel: Record<number, boolean> = {};
		r.ingredients.forEach((_, idx) => {
			sel[idx] = true;
		});
		selectedIngredients = sel;
	}

	function pushIngredientsToList() {
		if (!ingredientModalRecipe) return;
		const toAdd = ingredientModalRecipe.ingredients
			.filter((_, idx) => selectedIngredients[idx])
			.map((i) => ({
				name: i.name,
				qty: i.qty || '',
				category: i.category
			}));

		if (toAdd.length) {
			store.add(toAdd);
			showToast(`${toAdd.length} Zutat${toAdd.length > 1 ? 'en' : ''} auf die Einkaufsliste gesetzt!`);
		}
		ingredientModalRecipe = null;
	}

	function openPlanModal(r: Recipe) {
		viewingRecipe = null;
		planModalRecipe = r;
		planDate = new Date().toISOString().split('T')[0];
	}

	async function addToMealPlan() {
		if (!planModalRecipe) return;
		try {
			await fetch('/api/mealplan', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					dateStr: planDate,
					title: planModalRecipe.title,
					recipeId: planModalRecipe.id,
					mealType: 'dinner'
				})
			});
			showToast(`„${planModalRecipe.title}“ für ${planDate} eingeplant!`);
			planModalRecipe = null;
		} catch {
			showToast('Konnte nicht eingeplant werden');
		}
	}
</script>

<svelte:head><title>Rezepte · Haushaltsplaner</title></svelte:head>

<main class="page stack">
	<header class="topbar">
		<h1>Rezepte</h1>
		<div class="header-actions">
			<button class="primary sm pill-btn" onclick={() => (showAddMenu = true)}>+ Rezept</button>
			<a href="/einstellungen" class="header-icon-btn" aria-label="Einstellungen" title="Einstellungen">
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<circle cx="12" cy="12" r="3" />
					<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
				</svg>
			</a>
		</div>
	</header>

	<!-- Suche & Sortierung direkt auf dem Hintergrund -->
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
			</div>
			<select class="compact-select" bind:value={sortBy} aria-label="Sortierung">
				<option value="title">A–Z</option>
				<option value="last_cooked">Selten gekocht</option>
				<option value="newest">Neueste</option>
			</select>
		</div>

		{#if allTags.length}
			<div class="category-chips">
				<button class="chip" class:active={selectedTag === 'all'} onclick={() => (selectedTag = 'all')}>
					Alle ({recipes.length})
				</button>
				{#each allTags as tag}
					<button class="chip" class:active={selectedTag === tag} onclick={() => (selectedTag = tag)}>
						#{tag}
					</button>
				{/each}
			</div>
		{/if}
	</div>

	<!-- Rezepte-Karten -->
	{#if filteredRecipes.length === 0}
		<div class="empty-state-card">
			<div class="empty-icon">🍳</div>
			<p class="big">Noch keine Rezepte gefunden</p>
			<p class="muted small">
				Füge eure Lieblingsgerichte per Sprache, Link-Import oder manuell hinzu.
			</p>
			<button class="primary sm pill-btn" onclick={() => (showAddMenu = true)}>+ Erstes Rezept anlegen</button>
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
							{r.ingredients.length} Zutaten · {formatLastCooked(r.lastCookedAt)}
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
</main>

<AppTabs dueCount={store.dueSuggestions.length} />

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
			<button class="action-choice-card" onclick={openNew}>
				<span class="choice-icon">✍️</span>
				<div>
					<strong>Manuell eintragen</strong>
					<span class="muted small">Eigenes Rezept Schritt für Schritt ausfüllen</span>
				</div>
			</button>
		</div>
	</div>
{/if}

<!-- Sheet: Rezept-Leseansicht (Detailansicht zum Kochen) -->
{#if viewingRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => (viewingRecipe = null)}></div>
	<div class="sheet stack recipe-detail-sheet">
		<div class="sheet-handle"></div>
		<div class="sheet-header">
			<div>
				<h2>{viewingRecipe.title}</h2>
				<div class="detail-submeta muted small">
					<span>{viewingRecipe.servings} Portionen</span>
					{#if viewingRecipe.prepTimeMinutes}<span>· ⏱ {viewingRecipe.prepTimeMinutes} Min.</span>{/if}
					<span>· {formatLastCooked(viewingRecipe.lastCookedAt)}</span>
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
			<button class="primary sm pill-btn" onclick={() => openIngredientModal(viewingRecipe!)}>
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<circle cx="9" cy="21" r="1" />
					<circle cx="20" cy="21" r="1" />
					<path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
				</svg>
				<span>Zutaten auf Liste</span>
			</button>
			<button class="sm pill-btn" onclick={() => openPlanModal(viewingRecipe!)}>
				📅 Einplanen
			</button>
			<button class="sm pill-btn" onclick={() => markCooked(viewingRecipe!.id)}>
				✓ Heute gekocht
			</button>
			<button class="sm pill-btn" onclick={() => openEdit(viewingRecipe!)}>
				✎ Bearbeiten
			</button>
		</div>

		{#if viewingRecipe.ingredients.length}
			<div class="detail-section">
				<h3>Zutaten</h3>
				<ul class="detail-ingredients">
					{#each viewingRecipe.ingredients as ing}
						<li>
							<span class="ing-name">{ing.name}</span>
							{#if ing.qty}<span class="qty">{ing.qty}</span>{/if}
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

<!-- Modal: Zutaten auf Einkaufsliste übernehmen -->
{#if ingredientModalRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => (ingredientModalRecipe = null)}></div>
	<div class="sheet stack">
		<div class="sheet-handle"></div>
		<h2>🛒 Zutaten für „{ingredientModalRecipe.title}“</h2>
		<p class="muted small">Wähle aus, welche Zutaten auf die Einkaufsliste sollen:</p>
		<div class="ingredient-checklist">
			{#each ingredientModalRecipe.ingredients as ing, idx}
				<label class="checkbox-label">
					<input type="checkbox" bind:checked={selectedIngredients[idx]} />
					<span><strong>{ing.qty ? `${ing.qty} ` : ''}</strong>{ing.name}</span>
				</label>
			{/each}
		</div>
		<div class="row">
			<button type="button" onclick={() => (ingredientModalRecipe = null)}>Abbrechen</button>
			<button class="primary" onclick={pushIngredientsToList}>Auf Einkaufsliste (+)</button>
		</div>
	</div>
{/if}

<!-- Modal: Zum Essensplan hinzufügen -->
{#if planModalRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => (planModalRecipe = null)}></div>
	<div class="sheet stack">
		<div class="sheet-handle"></div>
		<h2>📅 „{planModalRecipe.title}“ einplanen</h2>
		<label>
			Tag auswählen
			<input type="date" bind:value={planDate} />
		</label>
		<div class="row">
			<button type="button" onclick={() => (planModalRecipe = null)}>Abbrechen</button>
			<button class="primary" onclick={addToMealPlan}>Im Wochenplan speichern</button>
		</div>
	</div>
{/if}

<!-- Modal / Sheet: Rezept bearbeiten -->
{#if editingRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => (editingRecipe = null)}></div>
	<form class="sheet stack recipe-editor" onsubmit={saveRecipeForm}>
		<div class="sheet-handle"></div>
		<div class="sheet-header">
			<h2>{isNewRecipe ? 'Neues Rezept' : 'Rezept bearbeiten'}</h2>
			{#if !isNewRecipe && editingRecipe.id}
				<button type="button" class="danger-link" onclick={() => deleteRecipe(editingRecipe!.id)}>Löschen</button>
			{/if}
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
			<button type="button" onclick={() => (editingRecipe = null)}>Abbrechen</button>
			<button class="primary" type="submit">Speichern</button>
		</div>
	</form>
{/if}

{#if toast}
	<div class="toast" role="status">
		<span>{toast}</span>
	</div>
{/if}
