<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import { CATEGORIES, DEFAULT_CATEGORY, normalizeName } from '#lib/categories.ts';
	import AppTabs from '#lib/client/AppTabs.svelte';
	import { getListStore } from '#lib/client/list.svelte.ts';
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
		showToast(isNewProduct ? `„${name}“ angelegt` : `„${name}“ aktualisiert`);
		editingProduct = null;
	}

	async function deleteProduct() {
		if (!editingProduct) return;
		const name = editingProduct.name;
		if (confirm(`„${name}“ wirklich aus dem Vorrat entfernen?`)) {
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

<svelte:head><title>Vorrat & Stammartikel · Haushaltsplaner</title></svelte:head>

<main class="page stack">
	<header class="topbar">
		<h1>Vorrat</h1>
		<div class="header-actions">
			<button class="primary sm pill-btn" onclick={openNew}>+ Stammartikel</button>
			<a href="/einstellungen" class="header-icon-btn" aria-label="Einstellungen" title="Einstellungen">
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<circle cx="12" cy="12" r="3" />
					<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
				</svg>
			</a>
		</div>
	</header>

	<!-- Fällige Vorschläge als kompakter Horizontal-Slider -->
	{#if dueProducts.length}
		<section class="due-block">
			<div class="section-label-row">
				<span class="section-eyebrow">💡 Jetzt fällig ({dueProducts.length})</span>
				<span class="muted small">Antippen für Einkaufsliste</span>
			</div>
			<div class="due-scroller">
				{#each dueProducts as p (p.name)}
					<button class="due-tile" onclick={() => addToList(p)}>
						<span class="due-tile-icon">{getCat(p.category).icon}</span>
						<div class="due-tile-body">
							<strong class="due-tile-name">{p.name}</strong>
							<span class="due-tile-sub">
								{#if p.defaultQty}{p.defaultQty} · {/if}{formatLastBought(p.lastBoughtAt)}
							</span>
						</div>
						<span class="due-tile-plus">+</span>
					</button>
				{/each}
			</div>
		</section>
	{/if}

	<!-- Suche & Kategorie-Chips ohne verschachtelte Außenkarte -->
	<div class="search-and-chips">
		<div class="search-box">
			<svg class="search-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
				<circle cx="11" cy="11" r="8" />
				<line x1="21" y1="21" x2="16.65" y2="16.65" />
			</svg>
			<input
				type="search"
				bind:value={searchQuery}
				placeholder="Stammartikel oder Verlauf durchsuchen …"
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
	</div>

	<!-- Flache, aufgeräumte Produktliste -->
	{#if filteredProducts.length === 0}
		<div class="empty-state-card">
			<p class="muted center">
				{#if searchQuery}Kein Artikel gefunden für „{searchQuery}“{:else}Noch keine Artikel im Verlauf vorhanden.{/if}
			</p>
		</div>
	{:else}
		<ul class="clean-list">
			{#each filteredProducts as p (p.name)}
				<li>
					<button
						class="star-btn"
						class:active={p.isStaple}
						onclick={() => store.toggleStaple(p.name)}
						title={p.isStaple ? 'Stammartikel (angeheftet)' : 'Als Stammartikel anheften'}
						aria-label={p.isStaple ? 'Stammartikel abwählen' : 'Als Stammartikel anheften'}
					>
						{p.isStaple ? '★' : '☆'}
					</button>

					<button class="item-main" onclick={() => openEdit(p)}>
						<div class="name-row">
							<span class="cat-dot">{getCat(p.category).icon}</span>
							<strong class="item-title">{p.name}</strong>
							{#if p.defaultQty}<span class="qty">{p.defaultQty}</span>{/if}
						</div>
						<div class="meta">
							<span>{formatLastBought(p.lastBoughtAt)}</span>
							{#if p.intervalDays}<span>· alle {p.intervalDays} Tage</span>{/if}
							{#if p.timesBought > 0}<span>· {p.timesBought}×</span>{/if}
						</div>
					</button>

					{#if isOnList(p.name)}
						<span class="status-pill on-list" title="Steht bereits auf der Einkaufsliste">✓ Liste</span>
					{:else}
						<button class="quick-add-btn" onclick={() => addToList(p)} aria-label="{p.name} auf Einkaufsliste setzen">
							+
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</main>

<AppTabs dueCount={dueProducts.length} />

{#if toast}
	<div class="toast" role="status">
		<span>{toast}</span>
	</div>
{/if}

{#if editingProduct}
	<div class="sheet-backdrop" role="presentation" onclick={() => (editingProduct = null)}></div>
	<form class="sheet stack" onsubmit={saveProduct}>
		<div class="sheet-handle"></div>
		<div class="sheet-header">
			<h2>{isNewProduct ? 'Neuer Stammartikel' : 'Artikel anpassen'}</h2>
			{#if !isNewProduct}
				<button type="button" class="danger-link" onclick={deleteProduct}>Löschen</button>
			{/if}
		</div>

		<div class="form-row-2">
			<label>
				Artikelname
				<input name="name" value={editingProduct.name} required placeholder="z. B. Hafermilch" />
			</label>
			<label>
				Standard-Menge
				<input name="defaultQty" value={editingProduct.defaultQty ?? ''} placeholder="z. B. 2L, 500g" />
			</label>
		</div>

		<div class="form-row-2">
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
					<option value="">Nach Bedarf</option>
					<option value="3">Alle 3 Tage</option>
					<option value="5">Alle 5 Tage</option>
					<option value="7">Jede Woche (7T)</option>
					<option value="14">Alle 2 Wochen</option>
					<option value="21">Alle 3 Wochen</option>
					<option value="30">Jeden Monat</option>
				</select>
			</label>
		</div>

		<label class="checkbox-label">
			<input type="checkbox" name="isStaple" checked={editingProduct.isStaple} />
			<span>Als festen Stammartikel merken (★)</span>
		</label>

		<div class="row">
			<button type="button" onclick={() => (editingProduct = null)}>Abbrechen</button>
			<button class="primary" type="submit">Speichern</button>
		</div>
	</form>
{/if}
