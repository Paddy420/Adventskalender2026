<script lang="ts">
	import { page } from '$app/state';

	let { dueCount = 0 }: { dueCount?: number } = $props();
	const path = $derived(page.url.pathname);
</script>

<nav class="bottom-nav" aria-label="Hauptnavigation">
	<a href="/" class="nav-item" class:active={path === '/'}>
		<span class="nav-icon">
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
				<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
				<line x1="3" y1="6" x2="21" y2="6" />
				<path d="M16 10a4 4 0 0 1-8 0" />
			</svg>
			{#if dueCount > 0}
				<span class="nav-badge">{dueCount}</span>
			{/if}
		</span>
		<span class="nav-label">Einkauf</span>
	</a>

	<a href="/essensplan" class="nav-item" class:active={path.startsWith('/essensplan') || path.startsWith('/rezepte')}>
		<span class="nav-icon">
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
				<rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
				<line x1="16" y1="2" x2="16" y2="6" />
				<line x1="8" y1="2" x2="8" y2="6" />
				<line x1="3" y1="10" x2="21" y2="10" />
			</svg>
		</span>
		<span class="nav-label">Essen</span>
	</a>
</nav>
