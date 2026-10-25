<script lang="ts">
	import type { AssistantActionCard } from '#lib/assistant-types.ts';
	import { assistant } from '../assistant.svelte.ts';

	let { card, messageId }: { card: AssistantActionCard; messageId?: string } = $props();

	let isUndoing = $state(false);

	async function handleUndo() {
		if (isUndoing || !card.undoId || card.undone) return;
		isUndoing = true;
		await assistant.undo(card.undoId, messageId, card.id);
		isUndoing = false;
	}
</script>

<div class="card action-card">
	<div class="action-body">
		<span class="action-icon">⚡</span>
		<span class="action-desc">{card.description}</span>
	</div>
	{#if card.undoId}
		<button
			type="button"
			class="undo-btn"
			class:is-undone={card.undone}
			disabled={card.undone || isUndoing}
			onclick={handleUndo}
		>
			{#if card.undone}
				✓ Rückgängig
			{:else if isUndoing}
				...
			{:else}
				↩ Rückgängig
			{/if}
		</button>
	{/if}
</div>

<style>
	.card {
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		padding: 0.5rem 0.65rem;
		margin-top: 0.4rem;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: 0.85rem;
	}

	.action-body {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		flex: 1;
	}

	.action-icon {
		font-size: 0.9rem;
	}

	.action-desc {
		font-weight: 500;
		color: var(--text);
	}

	.undo-btn {
		background: var(--card);
		border: 1px solid var(--line);
		color: var(--danger);
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
		padding: 0.2rem 0.5rem;
		border-radius: 6px;
		white-space: nowrap;
	}

	.undo-btn.is-undone {
		color: var(--muted);
		background: transparent;
		border-color: transparent;
		cursor: default;
	}
</style>
