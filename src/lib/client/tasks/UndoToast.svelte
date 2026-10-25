<script lang="ts">
	import { taskStore } from '../tasks.svelte.ts';

	let { store = taskStore } = $props();
</script>

{#if store.undoToast}
	<div class="undo-toast" role="status" aria-live="polite">
		<span class="toast-message">{store.undoToast.message}</span>
		<div class="toast-actions">
			<button
				type="button"
				class="undo-button"
				onclick={() => store.undoLast()}
			>
				Rückgängig
			</button>
			<button
				type="button"
				class="close-toast-btn"
				onclick={() => store.dismissUndo()}
				aria-label="Ausblenden"
			>
				✕
			</button>
		</div>
	</div>
{/if}

<style>
	.undo-toast {
		position: fixed;
		bottom: calc(var(--bottom-nav-h, 64px) + 16px);
		left: 50%;
		transform: translateX(-50%);
		z-index: 99;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.85rem;
		background: var(--card);
		color: var(--text);
		border: 1px solid var(--line);
		border-radius: 999px;
		padding: 0.55rem 1rem 0.55rem 1.15rem;
		box-shadow: var(--shadow-md);
		max-width: calc(100vw - 32px);
		width: max-content;
		animation: slide-up 0.2s cubic-bezier(0.16, 1, 0.3, 1);
	}

	@keyframes slide-up {
		from {
			opacity: 0;
			transform: translate(-50%, 12px);
		}
		to {
			opacity: 1;
			transform: translate(-50%, 0);
		}
	}

	.toast-message {
		font-size: 0.875rem;
		font-weight: 500;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 240px;
	}

	.toast-actions {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}

	.undo-button {
		background: var(--accent);
		color: #ffffff;
		border: none;
		border-radius: 999px;
		padding: 0.3rem 0.75rem;
		font-size: 0.82rem;
		font-weight: 600;
		cursor: pointer;
		transition: opacity 0.15s;
	}

	.undo-button:hover {
		opacity: 0.9;
	}

	.close-toast-btn {
		background: transparent;
		border: none;
		color: var(--muted);
		font-size: 0.85rem;
		padding: 0.2rem 0.4rem;
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.close-toast-btn:hover {
		color: var(--text);
	}
</style>
