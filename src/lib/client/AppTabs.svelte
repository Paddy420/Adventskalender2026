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
		</span>
		<span class="nav-label">Einkauf</span>
	</a>

	<a href="/regelmaessig" class="nav-item" class:active={path.startsWith('/regelmaessig')}>
		<span class="nav-icon">
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
				<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
				<polyline points="3.27 6.96 12 12.01 20.73 6.96" />
				<line x1="12" y1="22.08" x2="12" y2="12" />
			</svg>
			{#if dueCount > 0}
				<span class="nav-badge">{dueCount}</span>
			{/if}
		</span>
		<span class="nav-label">Vorrat</span>
	</a>

	<a href="/essensplan" class="nav-item" class:active={path.startsWith('/essensplan')}>
		<span class="nav-icon">
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
				<rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
				<line x1="16" y1="2" x2="16" y2="6" />
				<line x1="8" y1="2" x2="8" y2="6" />
				<line x1="3" y1="10" x2="21" y2="10" />
			</svg>
		</span>
		<span class="nav-label">Wochenplan</span>
	</a>

	<a href="/rezepte" class="nav-item" class:active={path.startsWith('/rezepte')}>
		<span class="nav-icon">
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
				<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
				<path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
			</svg>
		</span>
		<span class="nav-label">Rezepte</span>
	</a>
</nav>
