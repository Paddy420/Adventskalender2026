<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import AppTabs from '#lib/client/AppTabs.svelte';
	import { getListStore } from '#lib/client/list.svelte.ts';

	let { data, form }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	const store = getListStore(data.user.id);
	onMount(() => store.start());
</script>

<svelte:head><title>Einstellungen · Haushaltsplaner</title></svelte:head>

<main class="page stack">
	<header class="topbar">
		<a href="/" class="back" aria-label="Zurück">‹ Liste</a>
		<h1>Einstellungen</h1>
	</header>

	<AppTabs dueCount={store.dueSuggestions.length} />

	{#if data.welcome}
		<p class="card notice">Willkommen! Lege jetzt noch den Zugang für deine Partnerin bzw. deinen Partner an. Danach kannst du die App zum Startbildschirm hinzufügen (siehe unten).</p>
	{/if}

	<section class="card stack">
		<h2>Haushalt</h2>
		<ul class="members">
			{#each data.members as m (m.id)}
				<li><strong>{m.name}</strong> <span class="muted">@{m.username}</span></li>
			{/each}
		</ul>
		<details open={data.members.length < 2}>
			<summary>Person hinzufügen</summary>
			<form method="POST" action="?/addMember" class="stack">
				{#if form?.memberError}<p class="error">{form.memberError}</p>{/if}
				{#if form?.memberOk}<p class="ok">{form.memberOk}</p>{/if}
				<label>Name <input name="name" required /></label>
				<label>Benutzername <input name="username" required autocapitalize="none" /></label>
				<label>Startpasswort <input name="password" type="text" required minlength="8" autocomplete="off" /></label>
				<button class="primary">Hinzufügen</button>
			</form>
		</details>
	</section>

	<section class="card stack">
		<h2>KI</h2>
		{#if data.ai.enabled}
			<p class="ok">Aktiv (Modell: <code>{data.ai.model}</code>). Spracheingabe und automatische Zuordnung von Warengruppen laufen über Google Gemini.</p>
		{:else}
			<p class="muted">Nicht konfiguriert. Die Liste funktioniert trotzdem: Warengruppen werden per Stichwort erkannt, und die Spracheingabe nutzt die Diktierfunktion des Browsers (falls verfügbar).</p>
			<p class="muted small">Zum Aktivieren in Dokploy die Umgebungsvariable <code>GEMINI_API_KEY</code> setzen (optional <code>GEMINI_MODEL</code>) und neu deployen.</p>
		{/if}
	</section>

	<section class="card stack">
		<h2>App installieren</h2>
		<p class="small"><strong>iPhone (Safari):</strong> Teilen-Symbol → „Zum Home-Bildschirm“.</p>
		<p class="small"><strong>Android (Chrome):</strong> Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.</p>
	</section>

	<section class="card stack">
		<h2>Passwort ändern</h2>
		<form method="POST" action="?/password" class="stack">
			{#if form?.pwError}<p class="error">{form.pwError}</p>{/if}
			{#if form?.pwOk}<p class="ok">{form.pwOk}</p>{/if}
			<label>Aktuelles Passwort <input name="current" type="password" required autocomplete="current-password" /></label>
			<label>Neues Passwort <input name="next" type="password" required minlength="8" autocomplete="new-password" /></label>
			<button>Ändern</button>
		</form>
	</section>

	<form
		method="POST"
		action="?/logout"
		onsubmit={() => {
			try {
				for (const k of Object.keys(localStorage)) {
					if (k.startsWith('hp:')) localStorage.removeItem(k);
				}
			} catch {
				/* ignore */
			}
		}}
	>
		<button class="danger wide">Abmelden</button>
	</form>
</main>
