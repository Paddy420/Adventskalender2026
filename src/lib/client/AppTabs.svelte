<script lang="ts">
	import { page } from '$app/state';

	let { dueCount = 0 }: { dueCount?: number } = $props();
	const path = $derived(page.url.pathname);
</script>

<nav class="app-tabs">
	<a href="/" class="tab" class:active={path === '/'}>🛒 Einkauf</a>
	<a href="/regelmaessig" class="tab" class:active={path.startsWith('/regelmaessig')}>
		🔄 Regelmäßig
		{#if dueCount > 0}
			<span class="tab-badge">{dueCount}</span>
		{/if}
	</a>
	<a href="/rezepte" class="tab" class:active={path.startsWith('/rezepte')}>📖 Rezepte</a>
	<a href="/essensplan" class="tab" class:active={path.startsWith('/essensplan')}>📅 Essensplan</a>
	<a href="/einstellungen" class="tab" class:active={path.startsWith('/einstellungen')}>⚙️ Optionen</a>
</nav>
