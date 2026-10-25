<script lang="ts">
	import type { AssistantIngredientsCard } from '#lib/assistant-types.ts';
	import { assistant } from '../assistant.svelte.ts';

	let { card }: { card: AssistantIngredientsCard } = $props();

	// Local mutable state for selection initialized from card
	let items = $state<Array<{ id: string; name: string; amount?: string; unit?: string; category?: string; selected: boolean }>>([]);

	$effect(() => {
		items = card.items.map((i) => ({
			...i,
			selected: i.selected !== undefined ? i.selected : true
		}));
	});

	let isAdding = $state(false);

	const selectedCount = $derived(items.filter((i) => i.selected).length);
	const allSelected = $derived(items.length > 0 && selectedCount === items.length);

	function toggleAll() {
		const target = !allSelected;
		items = items.map((i) => ({ ...i, selected: target }));
	}

	function toggleItem(id: string) {
		items = items.map((i) => (i.id === id ? { ...i, selected: !i.selected } : i));
	}

	async function submitSelected() {
		if (isAdding || selectedCount === 0) return;
		isAdding = true;
		const selected = items.filter((i) => i.selected);
		await assistant.addSelectedIngredients(selected, card.id);
		isAdding = false;
	}
</script>

<div class="card ingredients-card">
	<div class="card-header">
		<div class="header-title">
			<span class="icon">🛒</span>
			<strong>{card.title || 'Zutaten für Einkaufsliste'}</strong>
		</div>
		{#if !card.submitted}
			<button type="button" class="btn-text" onclick={toggleAll}>
				{allSelected ? 'Keine' : 'Alle'}
			</button>
		{/if}
	</div>

	<div class="ingredients-list">
		{#each items as item (item.id)}
			<label class="ingredient-row" class:is-selected={item.selected} class:is-disabled={card.submitted}>
				<input
					type="checkbox"
					checked={item.selected}
					disabled={card.submitted}
					onchange={() => toggleItem(item.id)}
				/>
				<span class="ingredient-name">{item.name}</span>
				{#if item.amount || item.unit}
					<span class="ingredient-qty">
						{[item.amount, item.unit].filter(Boolean).join(' ')}
					</span>
				{/if}
			</label>
		{/each}
	</div>

	<div class="card-actions">
		{#if card.submitted}
			<div class="submitted-notice">
				<svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
					<path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd"/>
				</svg>
				Zutaten wurden zur Einkaufsliste hinzugefügt
			</div>
		{:else}
			<button
				type="button"
				class="primary submit-btn"
				disabled={selectedCount === 0 || isAdding}
				onclick={submitSelected}
			>
				{#if isAdding}
					<span class="spinner"></span>
					Hinzufügen...
				{:else}
					Ausgewählte Zutaten ({selectedCount}) hinzufügen
				{/if}
			</button>
		{/if}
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

	.btn-text {
		background: none;
		border: none;
		color: var(--accent);
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
		padding: 0.2rem 0.4rem;
	}

	.ingredients-list {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		max-height: 220px;
		overflow-y: auto;
		padding-right: 0.2rem;
	}

	.ingredient-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		background: var(--card);
		padding: 0.45rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--line);
		cursor: pointer;
		user-select: none;
		transition: background 0.15s;
	}

	.ingredient-row.is-disabled {
		cursor: default;
		opacity: 0.8;
	}

	.ingredient-row input[type="checkbox"] {
		width: 17px;
		height: 17px;
		margin: 0;
		cursor: inherit;
		accent-color: var(--accent);
	}

	.ingredient-name {
		flex: 1;
		font-weight: 500;
	}

	.ingredient-qty {
		color: var(--muted);
		font-size: 0.82rem;
		font-weight: 600;
		background: var(--surface-subtle);
		padding: 0.15rem 0.4rem;
		border-radius: 6px;
	}

	.card-actions {
		padding-top: 0.2rem;
	}

	.submit-btn {
		width: 100%;
		font-size: 0.88rem;
		padding: 0.55rem;
	}

	.submitted-notice {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		color: var(--accent);
		font-weight: 600;
		font-size: 0.85rem;
		padding: 0.4rem 0;
	}

	.spinner {
		display: inline-block;
		width: 14px;
		height: 14px;
		border: 2px solid rgba(255, 255, 255, 0.4);
		border-radius: 50%;
		border-top-color: #fff;
		animation: spin 0.8s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
