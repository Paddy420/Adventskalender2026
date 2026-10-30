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
		<h1>Einstellungen</h1>
	</header>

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
			<summary>+ Weitere Person einladen</summary>
			<form method="POST" action="?/addMember" class="stack">
				{#if form?.memberError}<p class="error">{form.memberError}</p>{/if}
				{#if form?.memberOk}<p class="ok">{form.memberOk}</p>{/if}
				<div class="form-row-2">
					<label>Name <input name="name" required placeholder="z. B. Lisa" /></label>
					<label>Benutzername <input name="username" required autocapitalize="none" placeholder="lisa" /></label>
				</div>
				<label>Startpasswort <input name="password" type="text" required minlength="8" autocomplete="off" /></label>
				<button class="primary">Person hinzufügen</button>
			</form>
		</details>
	</section>

	<section class="card stack">
		<h2>KI-Assistent</h2>
		{#if data.ai.enabled}
			<p class="ok small">✓ Aktiv (Modell: <code>{data.ai.model}</code>). Spracheingabe, Rezept-Diktat und automatische Warengruppen laufen über Google Gemini.</p>
		{:else}
			<p class="muted small">Nicht konfiguriert. Warengruppen werden lokal per Stichwort erkannt und Spracheingaben nutzen die Browser-Diktierfunktion.</p>
			<p class="muted small">Zum Aktivieren in Dokploy <code>GEMINI_API_KEY</code> setzen.</p>
		{/if}
	</section>

	<section class="card stack">
		<h2>Zum Startbildschirm hinzufügen</h2>
		<p class="small"><strong>iPhone (Safari):</strong> Teilen-Symbol → „Zum Home-Bildschirm“.</p>
		<p class="small"><strong>Android (Chrome):</strong> Menü ⋮ → „App installieren“.</p>
	</section>

	<section class="card stack">
		<h2>Datensicherung & Backup</h2>
		<p class="small muted">
			Lade eine vollständige Sicherung aller Daten (Einkaufsliste, Essensplan, Rezepte, Aufgaben und Historie) als SQLite-Datei herunter.
		</p>
		<p class="small muted">
			Tägliche automatische Sicherungen werden zusätzlich im Server-Ordner <code>data/backups/</code> aufbewahrt.
		</p>
		<div>
			<a
				href="/api/backup"
				download
				class="primary pill-btn inline-flex"
				style="text-decoration:none; display:inline-flex; align-items:center; gap:0.5rem; padding:0.6rem 1rem; border-radius:999px; font-weight:600;"
			>
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
					<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
					<polyline points="7 10 12 15 17 10" />
					<line x1="12" y1="15" x2="12" y2="3" />
				</svg>
				<span>Datenbank herunterladen (.db)</span>
			</a>
		</div>
	</section>

	<section class="card stack">
		<h2>Passwort ändern</h2>
		<form method="POST" action="?/password" class="stack">
			{#if form?.pwError}<p class="error">{form.pwError}</p>{/if}
			{#if form?.pwOk}<p class="ok">{form.pwOk}</p>{/if}
			<div class="form-row-2">
				<label>Aktuelles Passwort <input name="current" type="password" required autocomplete="current-password" /></label>
				<label>Neues Passwort <input name="next" type="password" required minlength="8" autocomplete="new-password" /></label>
			</div>
			<button>Passwort aktualisieren</button>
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

<AppTabs dueCount={store.dueSuggestions.length} tasksDueCount={data.tasksDueCount} />
