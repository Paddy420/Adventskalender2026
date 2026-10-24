<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import { CATEGORIES } from '#lib/categories.ts';
	import { getListStore } from '#lib/client/list.svelte.ts';
	import { dictateContinuous, dictationSupported, Recorder } from '#lib/client/voice.ts';
	import type { Recipe, RecipeIngredient } from '#lib/types.ts';

	let { data }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	const store = getListStore(data.user.id);
	onMount(() => store.start());

	// svelte-ignore state_referenced_locally
	let recipes = $state<Recipe[]>(data.recipes);
	let searchQuery = $state('');
	let selectedTag = $state('all');
	let sortBy = $state<'title' | 'last_cooked' | 'newest'>('title');

	let toast = $state<string | null>(null);
	let toastTimer: ReturnType<typeof setTimeout>;

	function showToast(msg: string) {
		clearTimeout(toastTimer);
		toast = msg;
		toastTimer = setTimeout(() => (toast = null), 4000);
	}

	// Modals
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
			openEdit({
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
			}, true);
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

	// --- Import per Link ---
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
			openEdit({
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
			}, true);
		} catch (e) {
			importError = (e as Error).message;
		} finally {
			importing = false;
		}
	}

	// --- Freitext / Sprache parsen ---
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
			openEdit({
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
			}, true);
		} catch (e) {
			showToast((e as Error).message);
		} finally {
			parsingText = false;
		}
	}

	function openNew() {
		isNewRecipe = true;
		editingRecipe = {
			id: '',
			householdId: '',
			title: '',
			description: '',
			sourceUrl: '',
			servings: 4,
			prepTimeMinutes: 30,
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

	// --- Zutaten auf Einkaufsliste übernehmen ---
	function openIngredientModal(r: Recipe) {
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

	// --- Zum Essensplan hinzufügen ---
	function openPlanModal(r: Recipe) {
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
		<h1>📖 Rezepte & Gerichte</h1>
		<div class="top-actions">
			<button class="primary sm" onclick={openNew}>+ Neu</button>
			<button class="secondary sm" onclick={() => (showTextModal = true)}>🎤 Sprechen / Text</button>
			<button class="secondary sm" onclick={() => (showImportModal = true)}>🌐 Link</button>
		</div>
	</header>

	<nav class="app-tabs">
		<a href="/" class="tab">🛒 Einkauf</a>
		<a href="/regelmaessig" class="tab">🔄 Regelmäßig</a>
		<a href="/rezepte" class="tab active">📖 Rezepte</a>
		<a href="/essensplan" class="tab">📅 Essensplan</a>
		<a href="/einstellungen" class="tab">⚙️ Optionen</a>
	</nav>

	<!-- Filter & Suche -->
	<section class="card stack">
		<div class="filter-row">
			<input
				type="search"
				bind:value={searchQuery}
				placeholder="Rezept oder Zutat suchen …"
				aria-label="Rezepte suchen"
			/>
			<select bind:value={sortBy} aria-label="Sortierung">
				<option value="title">A–Z</option>
				<option value="last_cooked">Lange nicht gekocht</option>
				<option value="newest">Neueste</option>
			</select>
		</div>

		{#if data.tags.length}
			<div class="category-chips">
				<button class="chip" class:active={selectedTag === 'all'} onclick={() => (selectedTag = 'all')}>
					Alle ({recipes.length})
				</button>
				{#each data.tags as tag}
					<button class="chip" class:active={selectedTag === tag} onclick={() => (selectedTag = tag)}>
						#{tag}
					</button>
				{/each}
			</div>
		{/if}

		<!-- Rezepte-Karten -->
		{#if filteredRecipes.length === 0}
			<div class="empty-state">
				<p class="big">Noch keine Rezepte gefunden 🍳</p>
				<p class="muted small">
					Füge eure Lieblingsgerichte hinzu oder importiere ein Rezept von Chefkoch & Co.
				</p>
				<div class="row center">
					<button class="primary sm" onclick={openNew}>+ Manuell anlegen</button>
					<button class="secondary sm" onclick={() => (showTextModal = true)}>🎤 Einsprechen / Text</button>
					<button class="secondary sm" onclick={() => (showImportModal = true)}>🌐 Link importieren</button>
				</div>
			</div>
		{:else}
			<div class="recipe-grid">
				{#each filteredRecipes as r (r.id)}
					<div class="recipe-card">
						<div class="recipe-header" onclick={() => openEdit(r)} role="button" tabindex="0" onkeydown={(e) => e.key === 'Enter' && openEdit(r)}>
							<h3>{r.title}</h3>
							{#if r.prepTimeMinutes}
								<span class="badge time-badge">⏱ {r.prepTimeMinutes} Min.</span>
							{/if}
						</div>

						{#if r.description}
							<p class="desc muted small">{r.description}</p>
						{/if}

						<div class="recipe-meta">
							<span>🥘 {r.ingredients.length} Zutaten</span>
							<span class="muted">· Zuletzt: {formatLastCooked(r.lastCookedAt)}</span>
						</div>

						{#if r.notes}
							<div class="recipe-note-preview">
								💡 <em>{r.notes}</em>
							</div>
						{/if}

						<div class="recipe-actions">
							<button class="btn-action" title="Zutaten auf Einkaufsliste" onclick={() => openIngredientModal(r)}>
								🛒 Zutaten
							</button>
							<button class="btn-action" title="Zum Essensplan" onclick={() => openPlanModal(r)}>
								📅 Planen
							</button>
							<button class="btn-action" title="Als gekocht markieren" onclick={() => markCooked(r.id)}>
								✓ Gekocht
							</button>
							<button class="btn-action edit" onclick={() => openEdit(r)}>
								✎
							</button>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</section>
</main>

<!-- Modal: Link Import -->
{#if showImportModal}
	<div class="sheet-backdrop" role="presentation" onclick={() => (showImportModal = false)}></div>
	<div class="sheet stack">
		<h2>🌐 Rezept per Link importieren</h2>
		<p class="muted small">Füge den Link zu einem Rezept (Chefkoch, Food-Blog etc.) ein. Zutaten und Zubereitung werden automatisch extrahiert.</p>
		<input
			type="url"
			bind:value={importUrl}
			placeholder="https://www.chefkoch.de/rezepte/..."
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
		<div class="sheet-header">
			<h2>🎤 Rezept einsprechen oder beschreiben</h2>
			<button type="button" class="close-btn" onclick={() => (showTextModal = false)}>✕</button>
		</div>
		<p class="muted small">
			Erzähl einfach frei Schnauze, was in dein Gericht gehört und wie du es zubereitest – entweder per Spracheingabe oder als Notiz. Die KI erkennt Zutaten, Mengenangaben und die Kochschritte automatisch.
		</p>

		<div class="voice-textarea-wrapper">
			<textarea
				bind:value={textInput}
				rows="6"
				placeholder="Tippe hier oder drücke auf das Mikrofon 🎤, z. B.:&#10;'Linsencurry für 3 Personen: 250g rote Linsen, 1 Dose Kokosmilch, 1 Zwiebel, 2 EL Currypaste. Zwiebel anbraten, Linsen und Paste dazu, mit Kokosmilch aufgießen und 15 Minuten köcheln lassen...'"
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
				<span class="pulsing-dot"></span> Ich höre zu ... (Einfach drauflos sprechen, zum Beenden ⏹ drücken)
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
		<h2>📅 „{planModalRecipe.title}“ einplanen</h2>
		<label>
			Tag auswählen
			<input type="date" bind:value={planDate} />
		</label>
		<div class="row">
			<button type="button" onclick={() => (planModalRecipe = null)}>Abbrechen</button>
			<button class="primary" onclick={addToMealPlan}>Im Essensplan speichern</button>
		</div>
	</div>
{/if}

<!-- Modal / Sheet: Rezept bearbeiten / Detailansicht -->
{#if editingRecipe}
	<div class="sheet-backdrop" role="presentation" onclick={() => (editingRecipe = null)}></div>
	<form class="sheet stack recipe-editor" onsubmit={saveRecipeForm}>
		<div class="sheet-header">
			<h2>{isNewRecipe ? 'Neues Rezept' : editingRecipe.title}</h2>
			{#if !isNewRecipe && editingRecipe.id}
				<button type="button" class="danger sm" onclick={() => deleteRecipe(editingRecipe!.id)}>Löschen</button>
			{/if}
		</div>

		<label>
			Titel des Gerichts
			<input bind:value={editingRecipe.title} required placeholder="z. B. Linsencurry mit Kokosmilch" />
		</label>

		<div class="form-row">
			<label>
				Portionen
				<input type="number" min="1" max="20" bind:value={editingRecipe.servings} />
			</label>
			<label>
				Zubereitungszeit (Min.)
				<input type="number" min="0" step="5" bind:value={editingRecipe.prepTimeMinutes} placeholder="z. B. 30" />
			</label>
		</div>

		<label>
			Kurzbeschreibung / Quelle
			<input bind:value={editingRecipe.description} placeholder="optional, z. B. Omas Rezept oder URL" />
		</label>

		<!-- Zutaten -->
		<div class="editor-section">
			<div class="section-head">
				<strong>Zutaten</strong>
				<button type="button" class="sm" onclick={addIngredientRow}>+ Zutat</button>
			</div>
			<div class="ingredient-rows">
				{#each editingRecipe.ingredients as ing, i}
					<div class="ingredient-input-row">
						<input class="qty-input" bind:value={ing.qty} placeholder="z. B. 400g" />
						<input class="name-input" bind:value={ing.name} placeholder="Zutat z. B. Nudeln" required />
						<select class="cat-select" bind:value={ing.category}>
							{#each CATEGORIES as c}
								<option value={c.id}>{c.icon} {c.label}</option>
							{/each}
						</select>
						<button type="button" class="remove-btn" onclick={() => removeIngredientRow(i)}>✕</button>
					</div>
				{/each}
			</div>
		</div>

		<!-- Schritte -->
		<div class="editor-section">
			<div class="section-head">
				<strong>Zubereitungsschritte</strong>
				<button type="button" class="sm" onclick={addInstructionRow}>+ Schritt</button>
			</div>
			<div class="instruction-rows">
				{#each editingRecipe.instructions as step, i}
					<div class="instruction-input-row">
						<span class="step-num">{i + 1}.</span>
						<textarea bind:value={editingRecipe.instructions[i]} rows="2" placeholder="Zubereitungsschritt ..."></textarea>
						<button type="button" class="remove-btn" onclick={() => removeInstructionRow(i)}>✕</button>
					</div>
				{/each}
			</div>
		</div>

		<!-- Tipps & Notizen für das nächste Mal -->
		<label class="notes-box">
			💡 <strong>Hinweise / Notizen für das nächste Mal</strong>
			<textarea
				bind:value={editingRecipe.notes}
				rows="3"
				placeholder="z. B. Nächstes Mal weniger Salz nehmen, Ofen nur 180°C statt 200°C..."
			></textarea>
		</label>

		<div class="row">
			<button type="button" onclick={() => (editingRecipe = null)}>Abbrechen</button>
			<button class="primary" type="submit">Rezept speichern</button>
		</div>
	</form>
{/if}

{#if toast}
	<div class="toast" role="status">
		<span>{toast}</span>
	</div>
{/if}
