<script lang="ts">
	import { taskStore } from '../tasks.svelte.ts';

	let { store = taskStore } = $props();
</script>

{#if store.undoToast}
	<div class="toast" role="status" aria-live="polite">
		<span>{store.undoToast.message}</span>
		<button
			type="button"
			onclick={() => store.undoLast()}
		>
			Rückgängig
		</button>
	</div>
{/if}
