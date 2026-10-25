<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';

	onMount(() => {
		goto('/essensplan?view=rezepte', { replaceState: true });
	});
</script>
