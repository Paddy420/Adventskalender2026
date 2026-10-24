<script lang="ts">
	import type { PageProps } from './$types';
	let { form }: PageProps = $props();
</script>

<svelte:head><title>Anmelden · Haushaltsplaner</title></svelte:head>

<main class="auth">
	<h1>🏡 Haushaltsplaner</h1>
	<form method="POST" class="card stack">
		{#if form?.error}<p class="error">{form.error}</p>{/if}
		<label>Benutzername <input name="username" required value={form?.username ?? ''} autocapitalize="none" autocomplete="username" /></label>
		<label>Passwort <input name="password" type="password" required autocomplete="current-password" /></label>
		<button class="primary">Anmelden</button>
		<p class="muted small">Du bleibst auf diesem Gerät dauerhaft angemeldet.</p>
	</form>
</main>
