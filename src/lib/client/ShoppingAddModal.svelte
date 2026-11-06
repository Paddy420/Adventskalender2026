<script lang="ts">
	import { tick } from 'svelte';
	import type { Product, ParsedItem } from '#lib/types.ts';
	import { parseQuickInput } from '#lib/client/list.svelte.ts';
	import { sheetDismiss } from './gestures/index.ts';

	let {
		open = false,
		dueSuggestions = [],
		getsuggestions,
		onadd,
		onclose
	}: {
		open: boolean;
		dueSuggestions: Product[];
		getsuggestions?: (query: string) => Array<{ name: string }>;
		onadd: (entries: ParsedItem[]) => void;
		onclose: () => void;
	} = $props();

	let input = $state('');
	let inputEl: HTMLInputElement | undefined = $state();
	const liveSuggestions = $derived(getsuggestions ? getsuggestions(input) : []);

	$effect(() => {
		if (open) {
			input = '';
			tick().then(() => {
				inputEl?.focus();
			});
		}
	});

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			onclose();
		}
	}

	function handleSubmit(e?: Event) {
		e?.preventDefault();
		const entries = parseQuickInput(input);
		if (!entries.length) return;
		onadd(entries);
		input = '';
		inputEl?.focus();
	}

	function pickSuggestion(name: string) {
		onadd([{ name }]);
		input = '';
		inputEl?.focus();
	}

	function pickDue(p: Product) {
		onadd([{ name: p.name, qty: p.defaultQty || '', category: p.category }]);
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div class="sheet-backdrop" role="presentation" onclick={onclose}></div>

	<div
		class="sheet shopping-add-sheet stack"
		use:sheetDismiss={{ ondismiss: onclose }}
		role="dialog"
		aria-modal="true"
		aria-labelledby="shopping-add-title"
	>
		<div class="sheet-handle"></div>

		<div class="sheet-header">
			<h2 id="shopping-add-title">Artikel hinzufügen</h2>
			<button type="button" class="close-btn" onclick={onclose} aria-label="Schließen">
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
					<line x1="18" y1="6" x2="6" y2="18" />
					<line x1="6" y1="6" x2="18" y2="18" />
				</svg>
			</button>
		</div>

		<!-- Input Row -->
		<form class="add-input-bar" onsubmit={handleSubmit}>
			<input
				bind:this={inputEl}
				bind:value={input}
				placeholder="Was fehlt? (z. B. Hafermilch, 2 Äpfel)"
				enterkeyhint="done"
				autocomplete="off"
				aria-label="Artikel eingeben"
			/>
			<button
				type="submit"
				class="primary submit-btn"
				disabled={!input.trim()}
				aria-label="Hinzufügen"
			>
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
					<line x1="12" y1="5" x2="12" y2="19" />
					<line x1="5" y1="12" x2="19" y2="12" />
				</svg>
			</button>
		</form>

		<!-- Autocomplete Vorschläge während der Eingabe -->
		{#if liveSuggestions.length > 0}
			<div class="suggestion-section">
				<div class="section-label">Passende Artikel:</div>
				<div class="chips-scroll">
					{#each liveSuggestions as s (s.name)}
						<button
							type="button"
							class="pill-chip"
							onclick={() => pickSuggestion(s.name)}
						>
							+ {s.name}
						</button>
					{/each}
				</div>
			</div>
		{/if}

		<!-- Fällige Stammartikel -->
		{#if dueSuggestions.length > 0}
			<div class="due-section">
				<div class="section-label">
					<span class="due-dot"></span>
					Fällige Stammartikel:
				</div>
				<div class="chips-scroll">
					{#each dueSuggestions as p (p.name)}
						<button
							type="button"
							class="pill-chip due-chip"
							onclick={() => pickDue(p)}
							title="{p.name} auf Liste setzen"
						>
							+ {p.name}
						</button>
					{/each}
				</div>
			</div>
		{/if}

		<div class="hint-text muted small">
			Tipp: Mehrere Artikel mit Komma trennen (z. B. <em>Brot, 2 Bananen, Käse</em>).
		</div>
	</div>
{/if}

<style>
	.shopping-add-sheet {
		width: 100%;
		max-width: min(600px, 100vw);
		box-sizing: border-box;
		overflow-x: hidden;
		min-width: 0;
		padding-bottom: calc(1.5rem + env(safe-area-inset-bottom));
	}

	.sheet-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		width: 100%;
	}

	.sheet-header h2 {
		min-width: 0;
		font-size: 1.15rem;
		margin: 0;
	}

	.add-input-bar {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		padding: 0.3rem 0.35rem 0.3rem 0.75rem;
		transition: border-color 0.15s, box-shadow 0.15s;
		min-width: 0;
		max-width: 100%;
		width: 100%;
		box-sizing: border-box;
	}

	.add-input-bar:focus-within {
		border-color: var(--accent);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
	}

	.add-input-bar input {
		flex: 1;
		min-width: 0;
		border: none;
		background: transparent;
		padding: 0.5rem 0.2rem;
		font-size: 1rem;
		outline: none;
		box-shadow: none;
	}

	.submit-btn {
		width: 40px;
		height: 40px;
		border-radius: var(--radius-sm);
		padding: 0;
		flex-shrink: 0;
		display: grid;
		place-items: center;
	}

	.submit-btn:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.suggestion-section,
	.due-section {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		min-width: 0;
		max-width: 100%;
		width: 100%;
		overflow: hidden;
	}

	.section-label {
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--muted);
		margin-bottom: 0.1rem;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}

	.due-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: #eab308;
		display: inline-block;
		flex-shrink: 0;
	}

	.chips-scroll {
		display: flex;
		gap: 0.4rem;
		overflow-x: auto;
		min-width: 0;
		max-width: 100%;
		width: 100%;
		padding-bottom: 0.25rem;
		scrollbar-width: none;
		-webkit-overflow-scrolling: touch;
		overscroll-behavior-x: contain;
	}

	.chips-scroll::-webkit-scrollbar {
		display: none;
	}

	.pill-chip {
		white-space: nowrap;
		background: var(--card);
		border: 1px solid var(--line);
		color: var(--text);
		border-radius: 999px;
		padding: 0.35rem 0.75rem;
		font-size: 0.85rem;
		font-weight: 550;
		cursor: pointer;
		transition: background 0.15s, border-color 0.15s, transform 0.1s;
		flex-shrink: 0;
	}

	.pill-chip:hover {
		background: var(--surface-subtle);
		border-color: var(--accent);
	}

	.pill-chip:active {
		transform: scale(0.96);
	}

	.pill-chip.due-chip {
		background: color-mix(in srgb, #eab308 12%, var(--card));
		border-color: color-mix(in srgb, #eab308 40%, var(--line));
		color: color-mix(in srgb, #ca8a04 90%, var(--text));
	}

	.hint-text {
		text-align: center;
		margin-top: 0.3rem;
		min-width: 0;
		max-width: 100%;
		word-break: break-word;
	}
</style>
