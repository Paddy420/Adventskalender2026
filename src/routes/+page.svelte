<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { PageProps } from './$types';
	import { CATEGORIES, DEFAULT_CATEGORY, isCategory } from '#lib/categories.ts';
	import AppTabs from '#lib/client/AppTabs.svelte';
	import { getListStore, parseQuickInput } from '#lib/client/list.svelte.ts';
	import { Recorder, dictate, dictationSupported, recorderSupported } from '#lib/client/voice.ts';
	import type { ListItem, ParsedItem } from '#lib/types.ts';

	let { data }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	const store = getListStore(data.user.id);
	onMount(() => store.start());

	let input = $state('');
	let inputEl: HTMLInputElement | undefined = $state();
	let flash = $state<Set<string>>(new Set());
	let toast = $state<{ text: string; undo?: () => void } | null>(null);
	let toastTimer: ReturnType<typeof setTimeout>;
	let editing = $state<ListItem | null>(null);
	let showDone = $state(false);
	let hideDueBanner = $state(false);

	const dueSuggestions = $derived(store.dueSuggestions);

	// Spracheingabe
	let voiceMode = $state<'ai' | 'dictation' | null>(null);
	let recording = $state(false);
	let processing = $state(false);
	let recorder: Recorder | null = null;
	let stopDictation: (() => void) | void;

	onMount(() => {
		voiceMode = data.aiEnabled && recorderSupported() ? 'ai' : dictationSupported() ? 'dictation' : null;
	});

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

	function showToast(text: string, undo?: () => void) {
		clearTimeout(toastTimer);
		toast = { text, undo };
		toastTimer = setTimeout(() => (toast = null), 5000);
	}

	function highlight(ids: string[]) {
		flash = new Set(ids);
		setTimeout(() => (flash = new Set()), 900);
	}

	function addEntries(entries: ParsedItem[], viaVoice = false) {
		const { added, existing } = store.add(entries);
		highlight([...added, ...existing]);
		if (viaVoice && added.length) {
			const names = entries.map((e) => e.name).join(', ');
			showToast(`Hinzugefügt: ${names}`, () => store.remove(...added));
		} else if (existing.length && !added.length) {
			showToast('Steht schon auf der Liste');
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

	async function toggleVoice() {
		if (processing) return;
		if (voiceMode === 'dictation') {
			if (recording) {
				stopDictation?.();
				return;
			}
			recording = true;
			stopDictation = dictate(
				async (text) => {
					input = text.replace(/\s+und\s+/gi, ', ');
					await tick();
					inputEl?.focus();
				},
				(err) => {
					recording = false;
					if (err && err !== 'no-speech' && err !== 'aborted') showToast('Diktat nicht möglich: ' + err);
				}
			);
			return;
		}
		if (!recording) {
			try {
				recorder = new Recorder();
				await recorder.start(45_000, () => recording && toggleVoice());
				recording = true;
			} catch {
				showToast('Kein Zugriff aufs Mikrofon');
				recorder = null;
			}
			return;
		}
		recording = false;
		processing = true;
		try {
			const blob = await recorder!.stop();
			if (!navigator.onLine) throw new Error('offline');
			const res = await fetch('/api/parse', {
				method: 'POST',
				headers: { 'content-type': blob.type || 'audio/webm' },
				body: blob
			});
			if (!res.ok) throw new Error(String(res.status));
			const { items } = (await res.json()) as { items: ParsedItem[] };
			if (!items.length) showToast('Nichts Einkaufbares erkannt');
			else addEntries(items, true);
		} catch (e) {
			showToast(
				(e as Error).message === 'offline'
					? 'Spracheingabe braucht Internet. Bitte tippen.'
					: 'Sprache konnte nicht erkannt werden'
			);
		} finally {
			processing = false;
			recorder = null;
		}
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
</script>

<svelte:head><title>Einkaufsliste · Haushaltsplaner</title></svelte:head>

<main class="page list-page">
	<header class="topbar">
		<div class="title-group">
			<h1>Einkaufsliste</h1>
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

	{#if dueSuggestions.length && !hideDueBanner}
		<div class="due-strip">
			<div class="due-strip-top">
				<span class="due-strip-label">💡 Oft gebraucht ({dueSuggestions.length})</span>
				<button class="due-close" onclick={() => (hideDueBanner = true)} aria-label="Ausblenden">✕</button>
			</div>
			<div class="due-banner-chips">
				{#each dueSuggestions.slice(0, 8) as p (p.name)}
					<button
						class="due-chip"
						onclick={() => addEntries([{ name: p.name, qty: p.defaultQty || '', category: p.category }])}
					>
						<span class="due-plus">+</span> {p.name}
					</button>
				{/each}
			</div>
		</div>
	{/if}

	{#if store.loaded && !open.length && !done.length}
		<div class="empty-hero">
			<div class="empty-icon">🛒</div>
			<p class="big">Alles eingekauft!</p>
			<p class="muted small">
				Tippe unten ein, was fehlt{voiceMode ? ', oder nutze das Mikrofon' : ''}. Mehrere Artikel einfach mit Komma trennen.
			</p>
		</div>
	{/if}

	<div class="groups-container">
		{#each groups as g (g.id)}
			<section class="group">
				<h2><span>{g.icon}</span> {g.label}</h2>
				<ul>
					{#each g.items as item (item.id)}
						<li class:flash={flash.has(item.id)}>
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
						</li>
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
						<li>
							<button class="check checked" onclick={() => store.toggle(item)} aria-label="{item.name} wieder öffnen">
								<span class="circle">✓</span>
								<span class="name">{item.name}</span>
								{#if item.qty}<span class="qty">{item.qty}</span>{/if}
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</main>

<div class="composer">
	{#if suggestions.length}
		<div class="suggestions">
			{#each suggestions as s (s.name)}
				<button type="button" onclick={() => pick(s.name)}>+ {s.name}</button>
			{/each}
		</div>
	{/if}
	<form class="composer-pill" onsubmit={submit}>
		<input
			bind:this={inputEl}
			bind:value={input}
			placeholder={recording ? 'Ich höre zu …' : processing ? 'Erkenne …' : 'Was fehlt? (z. B. Milch, 2 Äpfel)'}
			enterkeyhint="done"
			autocomplete="off"
			aria-label="Artikel hinzufügen"
		/>
		{#if voiceMode}
			<button
				type="button"
				class="composer-icon-btn mic"
				class:recording
				class:processing
				onclick={toggleVoice}
				aria-label={recording ? 'Aufnahme beenden' : 'Per Sprache hinzufügen'}
			>
				{#if processing}
					⏳
				{:else if recording}
					⏹
				{:else}
					<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
						<path d="M19 10v2a7 7 0 0 1-14 0v-2" />
						<line x1="12" y1="19" x2="12" y2="23" />
						<line x1="8" y1="23" x2="16" y2="23" />
					</svg>
				{/if}
			</button>
		{/if}
		<button type="submit" class="composer-icon-btn add" disabled={!input.trim()} aria-label="Hinzufügen">
			<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
				<line x1="12" y1="5" x2="12" y2="19" />
				<line x1="5" y1="12" x2="19" y2="12" />
			</svg>
		</button>
	</form>
</div>

<AppTabs dueCount={dueSuggestions.length} />

{#if toast}
	<div class="toast" role="status">
		<span>{toast.text}</span>
		{#if toast.undo}
			<button
				onclick={() => {
					toast?.undo?.();
					toast = null;
				}}>Rückgängig</button
			>
		{/if}
	</div>
{/if}

{#if editing}
	<div class="sheet-backdrop" role="presentation" onclick={() => (editing = null)}></div>
	<form class="sheet stack" onsubmit={saveEdit}>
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
