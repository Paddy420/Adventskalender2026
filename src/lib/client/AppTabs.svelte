<script lang="ts">
	import { page } from '$app/state';

	let { dueCount = 0 }: { dueCount?: number } = $props();
	const path = $derived(page.url.pathname);
</script>

<nav class="bottom-nav" aria-label="Hauptnavigation">
	<a href="/" class="nav-item" class:active={path === '/'}>
		<span class="nav-icon">
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
				<circle cx="9" cy="21" r="1" />
				<circle cx="20" cy="21" r="1" />
				<path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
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
				<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
				<path d="M7 2v20" />
				<path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
			</svg>
		</span>
		<span class="nav-label">Essen</span>
	</a>
</nav>
