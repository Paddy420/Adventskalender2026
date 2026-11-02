<script lang="ts">
	import '../app.css';
	import type { LayoutProps } from './$types';
	import { page } from '$app/state';
	import AssistantFAB from '#lib/client/AssistantFAB.svelte';
	import AssistantSheet from '#lib/client/AssistantSheet.svelte';
	import Toast from '#lib/client/Toast.svelte';
	import { assistant } from '#lib/client/assistant.svelte.ts';

	let { data, children }: LayoutProps = $props();

	$effect(() => {
		assistant.setUserId(data?.user?.id ?? null);
	});

	const isPublicRoute = $derived(
		['/login', '/setup', '/health'].some(
			(p) => page.url.pathname === p || page.url.pathname.startsWith(p + '/')
		)
	);

	const showAssistant = $derived(!isPublicRoute && !!data?.user && data.aiEnabled !== false);
</script>

{@render children()}

{#if showAssistant}
	<AssistantFAB />
	<AssistantSheet />
{/if}

<Toast />
