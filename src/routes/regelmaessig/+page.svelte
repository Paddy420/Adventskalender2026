<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import { CATEGORIES, DEFAULT_CATEGORY } from '#lib/categories.ts';
	import { getListStore } from '#lib/client/list.svelte.ts';
	import { normalizeName } from '#lib/categories.ts';
	import type { Product } from '#lib/types.ts';

	let { data }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	const store = getListStore(data.user.id);
	onMount(() => store.start());

	let searchQuery = $state('');
	let categoryFilter = $state<string>('all');
	let editingProduct = $state<Product | null>(null);
	let isNewProduct = $state(false);
	let toast = $state<string | null>(null);
	let toastTimer: ReturnType<typeof setTimeout>;

	function showToast(msg: string) {
		clearTimeout(toastTimer);
		toast = msg;
		toastTimer = setTimeout(() => (toast = null), 4000);
	}

	const openNames = $derived(
		new Set(store.items.filter((i) => !i.checked).map((i) => normalizeName(i.name)))
	);

	const isOnList = (name: string) => openNames.has(normalizeName(name));

	function formatLastBought(ts: number | null): string {
		if (!ts) return 'Noch nie gekauft';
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

	function addToList(p: Product) {
		store.add([{ name: p.name, qty: p.defaultQty || '', category: p.category }]);
		showToast(`„${p.name}“ auf die Einkaufsliste gesetzt`);
	}

	const filteredProducts = $derived.by(() => {
		const q = normalizeName(searchQuery);
		return store.products.filter((p) => {
			if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
			if (q && !normalizeName(p.name).includes(q)) return false;
			return true;
		});
	});

	const dueProducts = $derived(store.dueSuggestions);

	function openNew() {
		isNewProduct = true;
		editingProduct = {
			name: '',
			category: DEFAULT_CATEGORY,
			timesBought: 0,
			lastBoughtAt: null,
			isStaple: true,
			intervalDays: 7,
			defaultQty: ''
		};
	}

	function openEdit(p: Product) {
		isNewProduct = false;
		editingProduct = { ...p };
	}

	async function saveProduct(e: Event) {
		e.preventDefault();
		if (!editingProduct) return;
		const f = new FormData(e.currentTarget as HTMLFormElement);
		const name = String(f.get('name') ?? '').trim();
		if (!name) return;
		const category = String(f.get('category'));
		const isStaple = f.get('isStaple') === 'on';
		const intervalRaw = String(f.get('intervalDays'));
		const intervalDays = intervalRaw ? parseInt(intervalRaw, 10) : null;
		const defaultQty = String(f.get('defaultQty') ?? '').trim();

		const ok = await store.saveProduct({
			name,
			originalName: !isNewProduct ? editingProduct.name : undefined,
			category,
			isStaple,
			intervalDays: intervalDays && intervalDays > 0 ? intervalDays : null,
			defaultQty
		});

		if (!ok) {
			showToast('Speichern fehlgeschlagen (keine Verbindung)');
			return;
		}
		showToast(isNewProduct ? `„${name}“ als Stammartikel angelegt` : `„${name}“ aktualisiert`);
		editingProduct = null;
	}

	async function deleteProduct() {
		if (!editingProduct) return;
		const name = editingProduct.name;
		if (confirm(`„${name}“ wirklich aus den regelmäßigen Artikeln entfernen?`)) {
			const ok = await store.deleteProduct(name);
			if (!ok) {
				showToast('Löschen fehlgeschlagen (keine Verbindung)');
				return;
			}
			showToast(`„${name}“ entfernt`);
			editingProduct = null;
		}
	}

	const getCat = (id: string) => CATEGORIES.find((c) => c.id === id) ?? { label: 'Sonstiges', icon: '🛒' };
</script>

<svelte:head><title>Regelmäßige Artikel · Haushaltsplaner</title></svelte:head>

<main class="page stack">
	<header class="topbar">
		<h1>🔄 Regelmäßige Artikel</h1>
		<button class="primary sm" onclick={openNew}>+ Neuer Stammartikel</button>
	</header>

	<nav class="app-tabs">
		<a href="/" class="tab">🛒 Einkauf</a>
		<a href="/regelmaessig" class="tab active">
			🔄 Regelmäßig
			{#if dueProducts.length}
				<span class="tab-badge">{dueProducts.length}</span>
			{/if}
		</a>
		<a href="/rezepte" class="tab">📖 Rezepte</a>
		<a href="/essensplan" class="tab">📅 Essensplan</a>
		<a href="/einstellungen" class="tab">⚙️ Optionen</a>
	</nav>

	<p class="muted small">
		Hier siehst du Artikel, die ihr regelmäßig kauft oder als Stammartikel festgelegt habt. Du kannst sie mit einem Klick auf die Liste setzen oder neue Vorräte einpflegen.
	</p>

	<!-- Fällige Vorschläge -->
	{#if dueProducts.length}
		<section class="card stack due-section">
			<h2>💡 Fällig oder wahrscheinlich leer ({dueProducts.length})</h2>
			<p class="muted small">Diese Artikel wurden länger nicht gekauft oder haben ihren Rhythmus erreicht:</p>
			<div class="due-grid">
				{#each dueProducts as p (p.name)}
					<div class="due-card">
						<div class="due-info">
							<span class="icon">{getCat(p.category).icon}</span>
							<div>
								<strong>{p.name}</strong>
								{#if p.defaultQty}<span class="qty">{p.defaultQty}</span>{/if}
								<div class="muted small">{formatLastBought(p.lastBoughtAt)}</div>
							</div>
						</div>
						<button class="primary sm" onclick={() => addToList(p)}>+ Liste</button>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<!-- Suche & Filter -->
	<section class="card stack">
		<div class="filter-bar">
			<input
				type="search"
				bind:value={searchQuery}
				placeholder="Artikel suchen …"
				aria-label="Artikel suchen"
			/>
		</div>

		<div class="category-chips">
			<button
				class="chip"
				class:active={categoryFilter === 'all'}
				onclick={() => (categoryFilter = 'all')}
			>
				Alle ({store.products.length})
			</button>
			{#each CATEGORIES as cat (cat.id)}
				{@const count = store.products.filter((p) => p.category === cat.id).length}
				{#if count > 0}
					<button
						class="chip"
						class:active={categoryFilter === cat.id}
						onclick={() => (categoryFilter = cat.id)}
					>
						{cat.icon} {cat.label} ({count})
					</button>
				{/if}
			{/each}
		</div>

		<!-- Produktliste -->
		{#if filteredProducts.length === 0}
			<p class="muted center py">
				{#if searchQuery}Kein Artikel gefunden für „{searchQuery}“{:else}Noch keine Artikel im Verlauf vorhanden.{/if}
			</p>
		{:else}
			<ul class="staple-list">
				{#each filteredProducts as p (p.name)}
					<li>
						<button
							class="star-btn"
							class:active={p.isStaple}
							onclick={() => store.toggleStaple(p.name)}
							title={p.isStaple ? 'Stammartikel (angeheftet)' : 'Automatischer Verlauf (als Stammartikel anheften)'}
							aria-label="{p.isStaple ? 'Stammartikel abwählen' : 'Als Stammartikel anheften'}"
						>
							{p.isStaple ? '★' : '☆'}
						</button>

						<div class="info" onclick={() => openEdit(p)} role="button" tabindex="0" onkeydown={(e) => e.key === 'Enter' && openEdit(p)}>
							<div class="name-row">
								<span class="icon">{getCat(p.category).icon}</span>
								<strong>{p.name}</strong>
								{#if p.defaultQty}<span class="qty">{p.defaultQty}</span>{/if}
							</div>
							<div class="meta">
								<span>{formatLastBought(p.lastBoughtAt)}</span>
								{#if p.timesBought > 0}<span>· {p.timesBought}× gekauft</span>{/if}
								{#if p.intervalDays}<span>· alle {p.intervalDays} Tage</span>{/if}
							</div>
						</div>

						<div class="actions">
							{#if isOnList(p.name)}
								<span class="on-list-badge" title="Steht bereits offen auf der Einkaufsliste">✓ Auf Liste</span>
							{:else}
								<button class="add-btn" onclick={() => addToList(p)}>+ Liste</button>
							{/if}
							<button class="more-btn" onclick={() => openEdit(p)} aria-label="Bearbeiten">✎</button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</main>

<!-- Toast -->
{#if toast}
	<div class="toast" role="status">
		<span>{toast}</span>
	</div>
{/if}

<!-- Dialog: Artikel anlegen / bearbeiten -->
{#if editingProduct}
	<div class="sheet-backdrop" role="presentation" onclick={() => (editingProduct = null)}></div>
	<form class="sheet stack" onsubmit={saveProduct}>
		<h2>{isNewProduct ? 'Neuer Stammartikel' : 'Artikel anpassen'}</h2>
		
		<label>
			Artikelname
			<input name="name" value={editingProduct.name} required placeholder="z. B. Hafermilch, Butter, Gouda" />
		</label>

		<label>
			Standard-Menge (optional)
			<input name="defaultQty" value={editingProduct.defaultQty ?? ''} placeholder="z. B. 2 Packungen, 500g" />
		</label>

		<label>
			Warengruppe
			<select name="category" value={editingProduct.category}>
				{#each CATEGORIES as c (c.id)}
					<option value={c.id}>{c.icon} {c.label}</option>
				{/each}
			</select>
		</label>

		<label>
			Kauf-Rhythmus
			<select name="intervalDays" value={editingProduct.intervalDays ?? ''}>
				<option value="">Nach Bedarf (kein fester Rhythmus)</option>
				<option value="3">Alle 3 Tage</option>
				<option value="7">Jede Woche (7 Tage)</option>
				<option value="14">Alle 2 Wochen (14 Tage)</option>
				<option value="21">Alle 3 Wochen (21 Tage)</option>
				<option value="30">Jeden Monat (30 Tage)</option>
			</select>
		</label>

		<label class="checkbox-label">
			<input type="checkbox" name="isStaple" checked={editingProduct.isStaple} />
			<span>Als festen Stammartikel merken (oben anheften)</span>
		</label>

		<div class="row">
			{#if !isNewProduct}
				<button type="button" class="danger" onclick={deleteProduct}>Löschen</button>
			{/if}
			<button type="button" onclick={() => (editingProduct = null)}>Abbrechen</button>
			<button class="primary" type="submit">Speichern</button>
		</div>
	</form>
{/if}
