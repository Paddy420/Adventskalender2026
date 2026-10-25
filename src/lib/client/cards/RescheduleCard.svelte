<script lang="ts">
	import type { AssistantRescheduleCard } from '#lib/assistant-types.ts';
	import { assistant } from '../assistant.svelte.ts';

	let { card, messageId }: { card: AssistantRescheduleCard; messageId?: string } = $props();

	let isUndoing = $state(false);

	async function handleUndo() {
		if (isUndoing || !card.undoId || card.undone) return;
		isUndoing = true;
		await assistant.undo(card.undoId, messageId, card.id);
		isUndoing = false;
	}
</script>

<div class="card reschedule-card">
	<div class="card-header">
		<div class="header-title">
			<span class="icon">📅</span>
			<strong>{card.summary || 'Essensplan-Verschiebung'}</strong>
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

	<div class="changes-list">
		{#each card.changes as change (change.date)}
			<div class="change-row" class:is-skipped={change.isSkipped}>
				<div class="date-col">
					<span class="day-name">{change.dayName || ''}</span>
					<span class="date-num">{change.date}</span>
				</div>
				<div class="flow-col">
					{#if change.fromDish}
						<span class="from-dish" class:is-struck={change.toDish}>{change.fromDish}</span>
						{#if change.toDish}
							<span class="arrow">➔</span>
						{/if}
					{/if}
					{#if change.toDish}
						<span class="to-dish">{change.toDish}</span>
					{:else if change.isSkipped}
						<span class="skipped-label">[Ausgelassen / Auswärts]</span>
					{/if}
					{#if change.note}
						<span class="dish-note">({change.note})</span>
					{/if}
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.card {
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		padding: 0.75rem;
		margin-top: 0.6rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		font-size: 0.9rem;
	}

	.card-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 0.88rem;
		border-bottom: 1px solid var(--line);
		padding-bottom: 0.4rem;
	}

	.header-title {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}

	.undo-btn {
		background: var(--card);
		border: 1px solid var(--line);
		color: var(--danger);
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
		padding: 0.25rem 0.55rem;
		border-radius: 6px;
		transition: all 0.15s;
	}

	.undo-btn.is-undone {
		color: var(--muted);
		background: transparent;
		border-color: transparent;
		cursor: default;
	}

	.changes-list {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.change-row {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		background: var(--card);
		padding: 0.45rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--line);
		font-size: 0.85rem;
	}

	.date-col {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-width: 55px;
		padding-right: 0.4rem;
		border-right: 1px solid var(--line);
	}

	.day-name {
		font-weight: 700;
		font-size: 0.82rem;
		color: var(--accent);
	}

	.date-num {
		font-size: 0.72rem;
		color: var(--muted);
	}

	.flow-col {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.35rem;
		flex: 1;
	}

	.from-dish.is-struck {
		text-decoration: line-through;
		color: var(--muted);
	}

	.arrow {
		color: var(--muted);
		font-weight: 600;
		font-size: 0.8rem;
	}

	.to-dish {
		font-weight: 600;
		color: var(--text);
	}

	.skipped-label {
		color: var(--muted);
		font-style: italic;
	}

	.dish-note {
		color: var(--muted);
		font-size: 0.78rem;
	}
</style>
