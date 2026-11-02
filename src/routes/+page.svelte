<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { PageProps } from './$types';
	import { CATEGORIES, DEFAULT_CATEGORY, isCategory, normalizeName } from '#lib/categories.ts';
	import AppTabs from '#lib/client/AppTabs.svelte';
	import ShoppingAddModal from '#lib/client/ShoppingAddModal.svelte';
	import { toast } from '#lib/client/toast.svelte.ts';
	import { getListStore, parseQuickInput } from '#lib/client/list.svelte.ts';
	import { SwipeRow, sheetDismiss } from '#lib/client/gestures/index.ts';
	import type { ListItem, ParsedItem, Product } from '#lib/types.ts';

	let { data }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	const store = getListStore(data.user.id);
	onMount(() => store.start());

	let activeView = $state<'list' | 'products'>('list');

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		const v = params.get('view') || params.get('tab');
		if (v === 'artikel' || v === 'products') {
			activeView = 'products';
		}
	});

	function setView(view: 'list' | 'products') {
		activeView = view;
		const url = new URL(window.location.href);
		if (view === 'products') {
			url.searchParams.set('view', 'artikel');
		} else {
			url.searchParams.delete('view');
			url.searchParams.delete('tab');
		}
		history.replaceState({}, '', url.pathname + url.search);
	}

	let input = $state('');
	let inputEl: HTMLInputElement | undefined = $state();
	let isAddModalOpen = $state(false);
	let flash = $state<Set<string>>(new Set());
	let editing = $state<ListItem | null>(null);
	let showDone = $state(false);

	function openAddModal() {
		isAddModalOpen = true;
	}

	function handleFabClick() {
		if (activeView === 'list') {
			openAddModal();
		} else {
			openNewProduct();
		}
	}

	function showToast(text: string, undo?: () => void) {
		toast.show(text, undo);
	}

	let dueCollapsed = $state(false);
	const dueSuggestions = $derived(store.dueSuggestions);

	const memberName = (id: string | null) =>
		data.members.length > 1 && id && id !== data.user.id ? data.members.find((m) => m.id === id)?.name : null;

	const open = $derived(store.items.filter((i) => !i.checked));
	const done = $derived(
		store.items.filter((i) => i.checked).sort((a, b) => (b.checkedAt ?? 0) - (a.checkedAt ?? 0))
	);
	const groups = $derived(
		CATEGORIES.map((c) => ({
			...c,
			items: open
				.filter((i) => (isCategory(i.category) ? i.category : DEFAULT_CATEGORY) === c.id)
				.sort((a, b) => a.name.localeCompare(b.name, 'de'))
		})).filter((g) => g.items.length)
	);
	const suggestions = $derived(store.suggestions(input));

	function highlight(ids: string[]) {
		flash = new Set(ids);
		setTimeout(() => (flash = new Set()), 900);
	}

	function addEntries(entries: ParsedItem[]) {
		const { added, existing } = store.add(entries);
		highlight([...added, ...existing]);
		if (existing.length && !added.length) {
			showToast('Steht schon auf der Liste');
		} else if (added.length === 1) {
			showToast(`„${entries[0].name}“ hinzugefügt`);
		} else if (added.length > 1) {
			showToast(`${added.length} Artikel hinzugefügt`);
		}
	}

	function submit(e?: Event) {
		e?.preventDefault();
		const entries = parseQuickInput(input);
		if (!entries.length) return;
		addEntries(entries);
		input = '';
		inputEl?.focus();
	}

	function pick(name: string) {
		addEntries([{ name }]);
		input = '';
		inputEl?.focus();
	}

	function finishShopping() {
		const ids = done.map((i) => i.id);
		if (!ids.length) return;
		store.remove(...ids);
		showDone = false;
		showToast(`${ids.length} erledigte Artikel entfernt`);
	}

	function saveEdit(e: Event) {
		e.preventDefault();
		if (!editing) return;
		const f = new FormData(e.currentTarget as HTMLFormElement);
		const name = String(f.get('name') ?? '').trim() || editing.name;
		const qty = String(f.get('qty') ?? '').trim();
		const category = String(f.get('category'));
		const original = store.items.find((i) => i.id === editing!.id);
		const patch: { name?: string; qty?: string; category?: string } = {};
		if (name !== original?.name) patch.name = name;
		if (qty !== original?.qty) patch.qty = qty;
		if (category !== original?.category) patch.category = category;
		if (Object.keys(patch).length) store.update(editing.id, patch);
		editing = null;
	}

	function deleteEditing() {
		if (!editing) return;
		const item = editing;
		store.remove(item.id);
		editing = null;
		showToast(`„${item.name}“ gelöscht`, () =>
			store.add([{ name: item.name, qty: item.qty, category: item.category }])
		);
	}

	function deleteListItem(item: ListItem) {
		const backup = { ...item };
		store.remove(item.id);
		showToast(`„${item.name}“ gelöscht`, () =>
			store.add([{ name: backup.name, qty: backup.qty, category: backup.category }])
		);
	}

	// Artikel / Stammartikel Verwaltung
	let productSearch = $state('');
	let categoryFilter = $state<string>('all');
	let stapleOnlyFilter = $state<boolean>(false);
	let editingProduct = $state<Product | null>(null);
	let isNewProduct = $state(false);

	const openNames = $derived(
		new Set(open.map((i) => normalizeName(i.name)))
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

	function addProductToList(p: Product) {
		addEntries([{ name: p.name, qty: p.defaultQty || '', category: p.category }]);
		showToast(`„${p.name}“ auf die Einkaufsliste gesetzt`);
	}

	const filteredProducts = $derived.by(() => {
		const q = normalizeName(productSearch);
		return store.products.filter((p) => {
			if (stapleOnlyFilter && !p.isStaple) return false;
			if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
			if (q && !normalizeName(p.name).includes(q)) return false;
			return true;
		});
	});

	function openNewProduct() {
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

	function openEditProduct(p: Product) {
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
		const backup = { ...editingProduct };
		const name = backup.name;
		editingProduct = null;
		const ok = await store.deleteProduct(name);
		if (!ok) {
			toast.show('Löschen fehlgeschlagen (keine Verbindung)');
			return;
		}
		toast.show(`„${name}“ gelöscht`, () => { void store.saveProduct(backup); });
	}

	const getCat = (id: string) => CATEGORIES.find((c) => c.id === id) ?? { label: 'Sonstiges', icon: '🛒' };
</script>

<svelte:head>
	<title>{activeView === 'list' ? 'Einkaufsliste' : 'Artikel'} · Haushaltsplaner</title>
</svelte:head>

<main class="page list-page">
	<header class="topbar">
		<div class="title-group">
			<h1>{activeView === 'list' ? 'Einkaufsliste' : 'Artikel'}</h1>
			<span
				class="sync-pill"
				class:live={store.live && store.online && !store.pending}
				class:off={!store.online}
				title={!store.online
					? 'Offline: Änderungen werden später synchronisiert'
					: store.pending
						? 'Synchronisiere …'
						: store.live
							? 'Live verbunden'
							: 'Verbinde …'}
			>
				<span class="sync-dot"></span>
				{#if !store.online}Offline{#if store.pending} · {store.pending}{/if}{:else if store.pending}Sync …{:else if store.live}Live{:else}…{/if}
			</span>
		</div>
		<a href="/einstellungen" class="header-icon-btn" aria-label="Einstellungen" title="Einstellungen">
			<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
				<circle cx="12" cy="12" r="3" />
				<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
			</svg>
		</a>
	</header>

	<!-- Claude-style Pill Menu: Clean & No Emojis -->
	<div class="view-pill-bar">
		<div class="pill-nav" role="tablist" aria-label="Ansicht">
			<button
				type="button"
				role="tab"
				class="pill-nav-btn"
				class:active={activeView === 'list'}
				aria-selected={activeView === 'list'}
				onclick={() => setView('list')}
			>
				<span>Liste</span>
				{#if open.length > 0}
					<span class="pill-badge">{open.length}</span>
				{/if}
			</button>
			<button
				type="button"
				role="tab"
				class="pill-nav-btn"
				class:active={activeView === 'products'}
				aria-selected={activeView === 'products'}
				onclick={() => setView('products')}
			>
				<span>Artikel</span>
				{#if dueSuggestions.length > 0}
					<span class="pill-badge due">{dueSuggestions.length}</span>
				{/if}
			</button>
		</div>
	</div>

	{#if activeView === 'list'}
		<!-- Inspirations-Leiste: Fällige Vorräte im oberen Content-Flow -->
		{#if dueSuggestions.length > 0}
			<section class="top-suggestions-section" aria-label="Fällige Vorräte">
				<div class="top-suggestions-header">
					<div class="top-suggestions-title">
						<span class="sugg-badge-icon">💡</span>
						<strong>Fällige Vorräte</strong>
						<span class="chip-badge">{dueSuggestions.length}</span>
					</div>
					<button
						type="button"
						class="sugg-toggle-btn"
						onclick={() => (dueCollapsed = !dueCollapsed)}
						aria-label={dueCollapsed ? 'Fällige Vorräte anzeigen' : 'Fällige Vorräte ausblenden'}
					>
						{dueCollapsed ? 'Anzeigen' : 'Ausblenden'}
					</button>
				</div>

				{#if !dueCollapsed}
					<div class="top-suggestions-scroll" role="region" aria-label="Fällige Vorräte Vorschläge">
						{#each dueSuggestions as p (p.name)}
							<div class="suggestion-card">
								<button
									type="button"
									class="suggestion-card-main"
									onclick={() => addEntries([{ name: p.name }])}
									title="„{p.name}“ auf Einkaufsliste setzen"
								>
									<span class="suggestion-title">{p.name}</span>
									<span class="suggestion-meta">fällig</span>
								</button>
								<button
									type="button"
									class="suggestion-add-btn"
									onclick={() => addEntries([{ name: p.name }])}
									title="„{p.name}“ auf Einkaufsliste setzen"
									aria-label="„{p.name}“ auf Einkaufsliste setzen"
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

		<!-- Einkaufsliste Ansicht -->
		{#if store.loaded && !open.length && !done.length}
			<div class="empty-hero">
				<div class="empty-icon">🛒</div>
				<p class="big">Alles eingekauft!</p>
				<p class="muted small">
					Tippe unten auf das <strong>+</strong>, um Artikel hinzuzufügen. Mehrere Artikel einfach mit Komma trennen.
				</p>
				<button type="button" class="primary sm pill-btn" onclick={openAddModal}>
					+ Artikel hinzufügen
				</button>
			</div>
		{/if}

		<div class="groups-container">
			{#each groups as g (g.id)}
				<section class="group">
					<h2><span>{g.icon}</span> {g.label}</h2>
					<ul>
						{#each g.items as item (item.id)}
							<SwipeRow
								as="li"
								class={flash.has(item.id) ? 'flash' : ''}
								onswiperight={() => store.toggle(item)}
								onswipeleft={() => deleteListItem(item)}
								leftLabel="Abhaken"
								rightLabel="Löschen"
							>
								<div class="shopping-item-inner">
									<button class="check" onclick={() => store.toggle(item)} aria-label="{item.name} abhaken">
										<span class="circle"></span>
										<span class="name">{item.name}</span>
										{#if item.qty}<span class="qty">{item.qty}</span>{/if}
										{#if memberName(item.createdBy)}<span class="by">{memberName(item.createdBy)}</span>{/if}
									</button>
									<button class="more" onclick={() => (editing = { ...item })} aria-label="{item.name} bearbeiten">
										<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
											<circle cx="12" cy="12" r="1.5" />
											<circle cx="19" cy="12" r="1.5" />
											<circle cx="5" cy="12" r="1.5" />
										</svg>
									</button>
								</div>
							</SwipeRow>
						{/each}
					</ul>
				</section>
			{/each}
		</div>

		{#if done.length}
			<section class="done-section">
				<div class="done-bar">
					<button class="done-toggle" onclick={() => (showDone = !showDone)}>
						<span class="done-check-icon">✓</span>
						<span>Im Wagen ({done.length})</span>
						<span class="chevron">{showDone ? '▴' : '▾'}</span>
					</button>
					<button class="finish-inline-btn" onclick={finishShopping}>Abschließen</button>
				</div>
				{#if showDone}
					<ul class="done-list">
						{#each done as item (item.id)}
							<SwipeRow
								as="li"
								onswiperight={() => store.toggle(item)}
								onswipeleft={() => deleteListItem(item)}
								leftLabel="Zurück"
								rightLabel="Löschen"
								leftColor="var(--muted)"
							>
								<div class="shopping-item-inner">
									<button class="check checked" onclick={() => store.toggle(item)} aria-label="{item.name} wieder öffnen">
										<span class="circle">✓</span>
										<span class="name">{item.name}</span>
										{#if item.qty}<span class="qty">{item.qty}</span>{/if}
									</button>
								</div>
							</SwipeRow>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

	{:else}
		<!-- Artikel / Stammartikel Verwaltung -->
		<section class="products-view stack">
			<div class="products-header-row">
				<div class="search-box">
					<svg class="search-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
						<circle cx="11" cy="11" r="8" />
						<line x1="21" y1="21" x2="16.65" y2="16.65" />
					</svg>
					<input
						type="search"
						bind:value={productSearch}
						placeholder="Artikel durchsuchen …"
						aria-label="Artikel suchen"
					/>
				</div>
				<button class="primary sm pill-btn" onclick={openNewProduct}>+ Neu</button>
			</div>

			<div class="category-chips">
				<button
					class="chip"
					class:active={!stapleOnlyFilter && categoryFilter === 'all'}
					onclick={() => { stapleOnlyFilter = false; categoryFilter = 'all'; }}
				>
					Alle <span class="chip-badge">{store.products.length}</span>
				</button>
				<button
					class="chip"
					class:active={stapleOnlyFilter}
					onclick={() => { stapleOnlyFilter = !stapleOnlyFilter; }}
				>
					★ Stammartikel <span class="chip-badge">{store.products.filter((p) => p.isStaple).length}</span>
				</button>
				{#each CATEGORIES as cat (cat.id)}
					{@const count = store.products.filter((p) => p.category === cat.id).length}
					{#if count > 0}
						<button
							class="chip"
							class:active={categoryFilter === cat.id}
							onclick={() => { categoryFilter = categoryFilter === cat.id ? 'all' : cat.id; }}
						>
							{cat.icon} {cat.label} <span class="chip-badge">{count}</span>
						</button>
					{/if}
				{/each}
			</div>

			{#if filteredProducts.length === 0}
				<div class="empty-state-card">
					<p class="muted center">
						{#if productSearch}Kein Artikel gefunden für „{productSearch}“{:else}Noch keine Artikel vorhanden.{/if}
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
								title={p.isStaple ? 'Stammartikel' : 'Als Stammartikel merken'}
								aria-label={p.isStaple ? 'Stammartikel abwählen' : 'Als Stammartikel merken'}
							>
								{p.isStaple ? '★' : '☆'}
							</button>

							<button class="item-main" onclick={() => openEditProduct(p)}>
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
								<button
									type="button"
									class="quick-add-btn"
									onclick={() => addProductToList(p)}
									aria-label="{p.name} auf Einkaufsliste setzen"
									title="Auf Einkaufsliste setzen"
								>
									<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
										<line x1="12" y1="5" x2="12" y2="19" />
										<line x1="5" y1="12" x2="19" y2="12" />
									</svg>
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</main>

<!-- Shopping FAB (+), vertikal gestapelt direkt über dem KI-Assistent FAB -->
<button
	type="button"
	class="shopping-fab"
	onclick={handleFabClick}
	title={activeView === 'list' ? 'Artikel zur Einkaufsliste hinzufügen' : 'Neuen Stammartikel anlegen'}
	aria-label={activeView === 'list' ? 'Artikel hinzufügen' : 'Neuen Stammartikel anlegen'}
>
	<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
		<line x1="12" y1="5" x2="12" y2="19" />
		<line x1="5" y1="12" x2="19" y2="12" />
	</svg>
</button>

<ShoppingAddModal
	open={isAddModalOpen}
	{dueSuggestions}
	getsuggestions={(q) => store.suggestions(q)}
	onadd={addEntries}
	onclose={() => (isAddModalOpen = false)}
/>

<AppTabs dueCount={dueSuggestions.length} tasksDueCount={data.tasksDueCount} />

{#if editing}
	<div class="sheet-backdrop" role="presentation" onclick={() => (editing = null)}></div>
	<form class="sheet stack" use:sheetDismiss={{ ondismiss: () => (editing = null) }} onsubmit={saveEdit}>
		<div class="sheet-handle"></div>
		<div class="sheet-header">
			<h2>Artikel anpassen</h2>
			<button type="button" class="danger-link" onclick={deleteEditing}>Löschen</button>
		</div>
		<div class="form-row-2">
			<label>Name <input name="name" value={editing.name} required /></label>
			<label>Menge <input name="qty" value={editing.qty} placeholder="z. B. 500g" /></label>
		</div>
		<label>
			Warengruppe
			<select name="category" value={editing.category}>
				{#each CATEGORIES as c (c.id)}<option value={c.id}>{c.icon} {c.label}</option>{/each}
			</select>
		</label>
		<div class="row">
			<button type="button" onclick={() => (editing = null)}>Abbrechen</button>
			<button class="primary">Speichern</button>
		</div>
	</form>
{/if}

{#if editingProduct}
	<div class="sheet-backdrop" role="presentation" onclick={() => (editingProduct = null)}></div>
	<form class="sheet stack" use:sheetDismiss={{ ondismiss: () => (editingProduct = null) }} onsubmit={saveProduct}>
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
