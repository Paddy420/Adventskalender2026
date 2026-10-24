<script lang="ts">
	import type { PageProps } from './$types';
	let { form }: PageProps = $props();
</script>

<svelte:head><title>Einrichtung · Haushaltsplaner</title></svelte:head>

<main class="auth">
	<h1>🏡 Haushaltsplaner einrichten</h1>
	<p class="muted">Lege deinen Zugang an. Den Zugang für deine Partnerin bzw. deinen Partner fügst du danach in den Einstellungen hinzu.</p>
	<form method="POST" class="card stack">
		{#if form?.error}<p class="error">{form.error}</p>{/if}
		<label>Name des Haushalts <input name="household" value={form?.household ?? ''} placeholder="z. B. Familie Noll" /></label>
		<label>Dein Name <input name="name" required value={form?.name ?? ''} autocomplete="name" /></label>
		<label>Benutzername <input name="username" required value={form?.username ?? ''} autocapitalize="none" autocomplete="username" /></label>
		<label>Passwort <input name="password" type="password" required minlength="8" autocomplete="new-password" /></label>
		<button class="primary">Los geht's</button>
	</form>
</main>
