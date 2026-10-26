<script lang="ts">
	import type { TaskCategory } from '#lib/types.ts';
	import { TASK_ICONS, DEFAULT_TASK_ICON } from './taskIcons.ts';
	import TaskIcon from './TaskIcon.svelte';
	import { sheetDismiss } from '../gestures/index.ts';

	let {
		open = false,
		category = null,
		otherCategories = [],
		taskCount = 0,
		onclose,
		onsave,
		ondelete
	}: {
		open: boolean;
		category: TaskCategory | null;
		otherCategories?: TaskCategory[];
		taskCount?: number;
		onclose: () => void;
		onsave: (data: { id?: string; name: string; icon: string }) => void | Promise<void>;
		ondelete?: (categoryId: string, targetCategoryId?: string) => void | Promise<void>;
	} = $props();

	let name = $state('');
	let icon = $state(DEFAULT_TASK_ICON);
	let saving = $state(false);
	let deleting = $state(false);
	let showDeleteConfirm = $state(false);
	let targetCategoryId = $state<string>('');
	let errorMessage = $state<string | null>(null);

	$effect(() => {
		if (open) {
			if (category) {
				name = category.name;
				icon = category.icon || DEFAULT_TASK_ICON;
			} else {
				name = '';
				icon = DEFAULT_TASK_ICON;
			}
			showDeleteConfirm = false;
			targetCategoryId = otherCategories[0]?.id || '';
			errorMessage = null;
			saving = false;
			deleting = false;
		}
	});

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			onclose();
		}
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		const trimmedName = name.trim();
		if (!trimmedName) {
			errorMessage = 'Bitte gib einen Namen für den Bereich ein.';
			return;
		}
		errorMessage = null;
		saving = true;
		try {
			await onsave({
				id: category?.id,
				name: trimmedName,
				icon
			});
			onclose();
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : 'Fehler beim Speichern';
		} finally {
			saving = false;
		}
	}

	async function handleDelete() {
		if (!category || !ondelete) return;
		if (taskCount > 0 && !targetCategoryId) {
			errorMessage = 'Bitte wähle einen Zielbereich für die bestehenden Aufgaben aus.';
			return;
		}
		errorMessage = null;
		deleting = true;
		try {
			await ondelete(category.id, taskCount > 0 ? targetCategoryId : undefined);
			onclose();
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : 'Fehler beim Löschen';
		} finally {
			deleting = false;
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="sheet-backdrop"
		role="presentation"
		onclick={onclose}
	></div>

	<div
		class="sheet stack"
		use:sheetDismiss={{ ondismiss: onclose }}
		role="dialog"
		aria-modal="true"
		aria-labelledby="category-sheet-title"
	>
		<div class="sheet-handle"></div>

		<div class="sheet-header">
			<h2 id="category-sheet-title">
				{category ? 'Bereich anpassen' : 'Neuer Bereich'}
			</h2>
			{#if category && ondelete && !showDeleteConfirm}
				<button type="button" class="danger-link" onclick={() => (showDeleteConfirm = true)}>
					Löschen
				</button>
			{/if}
		</div>

		{#if errorMessage}
			<p class="error">{errorMessage}</p>
		{/if}

		{#if showDeleteConfirm && category}
			<div class="delete-confirmation-box stack">
				<p class="small">
					{#if taskCount > 0}
						Dieser Bereich enthält aktuell <strong>{taskCount} {taskCount === 1 ? 'Aufgabe' : 'Aufgaben'}</strong>.
						Wohin sollen diese Aufgaben verschoben werden?
					{:else}
						Möchtest du den Bereich „{category.name}“ wirklich löschen?
					{/if}
				</p>

				{#if taskCount > 0}
					{#if otherCategories.length > 0}
						<label>
							Verschieben in Bereich:
							<select bind:value={targetCategoryId}>
								{#each otherCategories as other}
									<option value={other.id}>{other.name}</option>
								{/each}
							</select>
						</label>
					{:else}
						<p class="error">
							Es ist kein weiterer Bereich vorhanden, in den Aufgaben verschoben werden können.
						</p>
					{/if}
				{/if}

				<div class="row">
					<button
						type="button"
						onclick={() => (showDeleteConfirm = false)}
						disabled={deleting}
					>
						Abbrechen
					</button>
					<button
						type="button"
						class="danger"
						onclick={handleDelete}
						disabled={deleting || (taskCount > 0 && !targetCategoryId)}
					>
						{deleting ? 'Löschen …' : 'Endgültig löschen'}
					</button>
				</div>
			</div>
		{:else}
			<form onsubmit={handleSubmit} class="stack">
				<label>
					Name des Bereichs
					<input
						type="text"
						bind:value={name}
						placeholder="z. B. Bad, Küche, Garten, Finanzen …"
						required
						maxlength={50}
					/>
				</label>

				<div>
					<label>
						Icon auswählen
						<div class="icon-grid" role="radiogroup" aria-label="Icon auswählen">
							{#each TASK_ICONS as item}
								<button
									type="button"
									role="radio"
									aria-checked={icon === item.id}
									title={item.label}
									class="icon-picker-btn"
									class:selected={icon === item.id}
									onclick={() => (icon = item.id)}
								>
									<TaskIcon name={item.id} size={20} />
								</button>
							{/each}
						</div>
					</label>
				</div>

				<div class="row">
					<button type="button" onclick={onclose}>Abbrechen</button>
					<button type="submit" class="primary" disabled={saving || !name.trim()}>
						{saving ? 'Speichern …' : category ? 'Speichern' : 'Bereich anlegen'}
					</button>
				</div>
			</form>
		{/if}
	</div>
{/if}

<style>
	.icon-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(42px, 1fr));
		gap: 0.4rem;
		max-height: 160px;
		overflow-y: auto;
		padding: 0.4rem;
		background: var(--surface-subtle);
		border-radius: var(--radius-sm);
		border: 1px solid var(--line);
		margin-top: 0.3rem;
	}

	.icon-picker-btn {
		width: 42px;
		height: 42px;
		padding: 0;
		border-radius: 9px;
		background: var(--card);
		border: 1.5px solid transparent;
		color: var(--text);
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
		transition: all 0.15s ease;
	}

	.icon-picker-btn:hover {
		border-color: var(--line);
	}

	.icon-picker-btn.selected {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}

	.delete-confirmation-box {
		padding: 0.25rem 0;
	}
</style>