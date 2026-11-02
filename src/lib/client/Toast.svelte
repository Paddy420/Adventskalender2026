<script lang="ts">
	import { toast } from './toast.svelte.ts';
</script>

{#if toast.current}
	<div class="toast" role="status" aria-live="polite">
		<span>{toast.current.text}</span>
		{#if toast.current.undo}
			<button
				type="button"
				onclick={() => {
					const undoFn = toast.current?.undo;
					toast.clear();
					void undoFn?.();
				}}
			>
				Rückgängig
			</button>
		{/if}
	</div>
{/if}
