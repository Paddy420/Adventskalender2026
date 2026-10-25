<script lang="ts">
	import type { AssistantRecipeCard } from '#lib/assistant-types.ts';
	import { assistant } from '../assistant.svelte.ts';

	let { card }: { card: AssistantRecipeCard } = $props();

	let activeTab = $state<'ingredients' | 'steps'>('ingredients');
	let isSaving = $state(false);
	let isScheduling = $state(false);
	let isAddingIngredients = $state(false);
	let showDatePicker = $state(false);
	let targetDate = $state(new Date().toISOString().slice(0, 10));
	let ingredientsAdded = $state(false);

	async function handleSaveRecipe() {
		if (isSaving || card.saved) return;
		isSaving = true;
		await assistant.saveRecipe(card.recipe, card.id);
		isSaving = false;
	}

	async function handleSchedule(dateStr: string) {
		if (isScheduling) return;
		isScheduling = true;
		await assistant.scheduleRecipe(card.recipe.title, dateStr, card.id);
		isScheduling = false;
		showDatePicker = false;
	}

	async function handleAddIngredients() {
		if (isAddingIngredients || ingredientsAdded) return;
		isAddingIngredients = true;
		const items = card.recipe.ingredients.map((ing) => ({
			name: ing.name,
			amount: ing.amount,
			unit: ing.unit
		}));
		await assistant.addSelectedIngredients(items);
		ingredientsAdded = true;
		isAddingIngredients = false;
	}

	function getTomorrowStr(): string {
		const d = new Date();
		d.setDate(d.getDate() + 1);
		return d.toISOString().slice(0, 10);
	}
</script>

<div class="card recipe-card">
	<div class="card-header">
		<div class="header-main">
			<span class="icon">🍳</span>
			<h4 class="recipe-title">{card.recipe.title}</h4>
		</div>
		<div class="meta-row">
			{#if card.recipe.servings}
				<span class="meta-badge">👥 {card.recipe.servings} Port.</span>
			{/if}
			{#if card.recipe.prepTimeMinutes}
				<span class="meta-badge">⏱️ {card.recipe.prepTimeMinutes} Min</span>
			{/if}
		</div>
	</div>

	{#if card.recipe.description}
		<p class="recipe-desc">{card.recipe.description}</p>
	{/if}

	<div class="tabs-bar">
		<button
			type="button"
			class="tab-btn"
			class:active={activeTab === 'ingredients'}
			onclick={() => (activeTab = 'ingredients')}
		>
			Zutaten ({card.recipe.ingredients.length})
		</button>
		{#if card.recipe.instructions && card.recipe.instructions.length > 0}
			<button
				type="button"
				class="tab-btn"
				class:active={activeTab === 'steps'}
				onclick={() => (activeTab = 'steps')}
			>
				Zubereitung ({card.recipe.instructions.length})
			</button>
		{/if}
	</div>

	<div class="tab-content">
		{#if activeTab === 'ingredients'}
			<ul class="ingredients-list">
				{#each card.recipe.ingredients as ing, i (i)}
					<li class="ing-item">
						<span class="bullet">•</span>
						<span class="ing-name">{ing.name}</span>
						{#if ing.amount || ing.unit}
							<span class="ing-qty">{[ing.amount, ing.unit].filter(Boolean).join(' ')}</span>
						{/if}
					</li>
				{/each}
			</ul>
		{:else if activeTab === 'steps' && card.recipe.instructions}
			<ol class="steps-list">
				{#each card.recipe.instructions as step, i (i)}
					<li class="step-item">
						<span class="step-num">{i + 1}.</span>
						<span class="step-text">{step}</span>
					</li>
				{/each}
			</ol>
		{/if}
	</div>

	{#if showDatePicker}
		<div class="date-picker-box">
			<div class="date-picker-header">
				<strong>Tag für den Essensplan wählen:</strong>
				<button type="button" class="close-picker" onclick={() => (showDatePicker = false)}>✕</button>
			</div>
			<div class="quick-dates">
				<button type="button" class="quick-date-btn" onclick={() => handleSchedule(new Date().toISOString().slice(0, 10))}>
					Heute
				</button>
				<button type="button" class="quick-date-btn" onclick={() => handleSchedule(getTomorrowStr())}>
					Morgen
				</button>
			</div>
			<div class="custom-date-row">
				<input type="date" bind:value={targetDate} />
				<button type="button" class="primary" onclick={() => handleSchedule(targetDate)}>
					Setzen
				</button>
			</div>
		</div>
	{/if}

	<div class="action-buttons">
		<button
			type="button"
			class="action-btn"
			class:is-done={card.saved}
			disabled={card.saved || isSaving}
			onclick={handleSaveRecipe}
		>
			{#if card.saved}
				✓ Gespeichert
			{:else if isSaving}
				Speichern...
			{:else}
				💾 Rezept speichern
			{/if}
		</button>

		<button
			type="button"
			class="action-btn"
			class:is-done={!!card.scheduledDate}
			disabled={!!card.scheduledDate || isScheduling}
			onclick={() => (showDatePicker = !showDatePicker)}
		>
			{#if card.scheduledDate}
				✓ Geplant ({card.scheduledDate})
			{:else}
				📅 Auf Plan setzen
			{/if}
		</button>

		<button
			type="button"
			class="action-btn"
			class:is-done={ingredientsAdded}
			disabled={ingredientsAdded || isAddingIngredients}
			onclick={handleAddIngredients}
		>
			{#if ingredientsAdded}
				✓ Zutaten im Einkauf
			{:else if isAddingIngredients}
				...
			{:else}
				🛒 Zutaten in Einkauf
			{/if}
		</button>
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
		flex-direction: column;
		gap: 0.35rem;
		border-bottom: 1px solid var(--line);
		padding-bottom: 0.4rem;
	}

	.header-main {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}

	.recipe-title {
		margin: 0;
		font-size: 0.95rem;
		font-weight: 700;
		color: var(--text);
	}

	.meta-row {
		display: flex;
		gap: 0.4rem;
	}

	.meta-badge {
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: 6px;
		padding: 0.15rem 0.4rem;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--muted);
	}

	.recipe-desc {
		margin: 0;
		font-size: 0.82rem;
		color: var(--muted);
		line-height: 1.35;
	}

	.tabs-bar {
		display: flex;
		gap: 0.35rem;
		border-bottom: 1px solid var(--line);
		padding-bottom: 0.3rem;
	}

	.tab-btn {
		background: none;
		border: none;
		padding: 0.25rem 0.5rem;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--muted);
		border-radius: 6px;
		cursor: pointer;
	}

	.tab-btn.active {
		background: var(--card);
		color: var(--accent);
		border: 1px solid var(--line);
	}

	.tab-content {
		max-height: 180px;
		overflow-y: auto;
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 0.5rem;
	}

	.ingredients-list,
	.steps-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.83rem;
	}

	.ing-item {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}

	.bullet {
		color: var(--accent);
		font-weight: 700;
	}

	.ing-name {
		flex: 1;
	}

	.ing-qty {
		color: var(--muted);
		font-weight: 600;
	}

	.step-item {
		display: flex;
		gap: 0.4rem;
		line-height: 1.3;
	}

	.step-num {
		font-weight: 700;
		color: var(--accent);
		min-width: 18px;
	}

	.date-picker-box {
		background: var(--card);
		border: 1px solid var(--accent);
		border-radius: 8px;
		padding: 0.6rem;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		font-size: 0.82rem;
	}

	.date-picker-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}

	.close-picker {
		background: none;
		border: none;
		cursor: pointer;
		color: var(--muted);
		padding: 0;
	}

	.quick-dates {
		display: flex;
		gap: 0.4rem;
	}

	.quick-date-btn {
		flex: 1;
		padding: 0.3rem 0.5rem;
		font-size: 0.8rem;
		background: var(--surface-subtle);
		border: 1px solid var(--line);
	}

	.custom-date-row {
		display: flex;
		gap: 0.4rem;
	}

	.custom-date-row input {
		padding: 0.35rem 0.5rem;
		font-size: 0.85rem;
	}

	.action-buttons {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
		gap: 0.35rem;
		padding-top: 0.2rem;
	}

	.action-btn {
		font-size: 0.78rem;
		padding: 0.45rem 0.4rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		justify-content: center;
	}

	.action-btn.is-done {
		color: var(--accent);
		border-color: var(--accent-soft);
		background: var(--accent-soft);
		cursor: default;
	}
</style>
