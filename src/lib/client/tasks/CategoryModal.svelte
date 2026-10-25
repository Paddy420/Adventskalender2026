<script lang="ts">
	import type { TaskCategory } from '#lib/types.ts';
	import { TASK_ICONS, DEFAULT_TASK_ICON } from './taskIcons.ts';
	import TaskIcon from './TaskIcon.svelte';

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

	// Synchronisiere Formularfelder wenn Modal geöffnet oder Kategorie geändert wird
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
		class="sheet category-sheet"
		role="dialog"
		aria-modal="true"
		aria-labelledby="category-sheet-title"
	>
		<div class="sheet-handle"></div>
		<header class="sheet-header">
			<h2 id="category-sheet-title">
				{category ? 'Bereich bearbeiten' : 'Neuer Bereich'}
			</h2>
			<button type="button" class="close-btn" onclick={onclose} aria-label="Schließen">✕</button>
		</header>

		{#if errorMessage}
			<div class="error-banner" role="alert">{errorMessage}</div>
		{/if}

		{#if showDeleteConfirm && category}
			<div class="delete-confirmation-box">
				<h3>Bereich „{category.name}“ löschen?</h3>

				{#if taskCount > 0}
					<p class="delete-warning">
						Dieser Bereich enthält aktuell <strong>{taskCount} {taskCount === 1 ? 'Aufgabe' : 'Aufgaben'}</strong>.
						Wohin sollen diese Aufgaben verschoben werden?
					</p>

					{#if otherCategories.length > 0}
						<label class="field-label" for="target-cat-select">
							Verschieben in Bereich:
							<select id="target-cat-select" bind:value={targetCategoryId} class="category-select">
								{#each otherCategories as other}
									<option value={other.id}>{other.name}</option>
								{/each}
							</select>
						</label>
					{:else}
						<div class="error-banner">
							Es ist kein weiterer Bereich vorhanden, in den Aufgaben verschoben werden können. Bitte lege zuerst einen zweiten Bereich an oder lösche die Aufgaben einzeln.
						</div>
					{/if}
				{:else}
					<p class="delete-hint">Dieser Bereich enthält keine Aufgaben und kann sicher gelöscht werden.</p>
				{/if}

				<div class="confirm-actions">
					<button
						type="button"
						class="cancel-btn"
						onclick={() => (showDeleteConfirm = false)}
						disabled={deleting}
					>
						Abbrechen
					</button>
					<button
						type="button"
						class="danger-btn"
						onclick={handleDelete}
						disabled={deleting || (taskCount > 0 && !targetCategoryId)}
					>
						{#if deleting}
							Löschen...
						{:else}
							Endgültig löschen
						{/if}
					</button>
				</div>
			</div>
		{:else}
			<form onsubmit={handleSubmit} class="category-form">
				<label class="field-label">
					<span>Name des Bereichs</span>
					<!-- svelte-ignore a11y_autofocus -->
					<input
						type="text"
						bind:value={name}
						placeholder="z. B. Haushalt, Garten, Finanzen..."
						required
						maxlength={50}
						autofocus
					/>
				</label>

				<div class="icon-section">
					<span class="field-label-text">Icon auswählen</span>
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
								<TaskIcon name={item.id} size={22} />
								<span class="sr-only">{item.label}</span>
							</button>
						{/each}
					</div>
				</div>

				<div class="form-footer">
					{#if category && ondelete}
						<button
							type="button"
							class="text-danger-btn"
							onclick={() => (showDeleteConfirm = true)}
						>
							Bereich löschen
						</button>
					{:else}
						<div></div>
					{/if}

					<div class="main-buttons">
						<button type="button" class="cancel-btn" onclick={onclose}>Abbrechen</button>
						<button type="submit" class="submit-btn" disabled={saving || !name.trim()}>
							{saving ? 'Speichern...' : category ? 'Aktualisieren' : 'Bereich anlegen'}
						</button>
					</div>
				</div>
			</form>
		{/if}
	</div>
{/if}

<style>
	.category-sheet {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.error-banner {
		background: var(--danger-soft);
		color: var(--danger);
		padding: 0.6rem 0.8rem;
		border-radius: var(--radius-sm);
		font-size: 0.875rem;
		line-height: 1.4;
	}

	.category-form {
		display: flex;
		flex-direction: column;
		gap: 1.1rem;
	}

	.field-label {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-weight: 600;
		font-size: 0.9rem;
	}

	.field-label-text {
		font-weight: 600;
		font-size: 0.9rem;
		margin-bottom: 0.4rem;
		display: block;
	}

	.icon-section {
		display: flex;
		flex-direction: column;
	}

	.icon-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
		gap: 0.5rem;
		max-height: 180px;
		overflow-y: auto;
		padding: 0.4rem;
		background: var(--surface-subtle);
		border-radius: var(--radius-sm);
		border: 1px solid var(--line);
	}

	.icon-picker-btn {
		width: 44px;
		height: 44px;
		padding: 0;
		border-radius: 10px;
		background: var(--card);
		border: 2px solid transparent;
		color: var(--text);
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
		transition: all 0.15s ease;
	}

	.icon-picker-btn:hover {
		background: var(--surface-subtle);
		border-color: var(--line);
	}

	.icon-picker-btn.selected {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}

	.form-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--line);
		margin-top: 0.5rem;
		flex-wrap: wrap;
	}

	.main-buttons {
		display: flex;
		gap: 0.5rem;
		margin-left: auto;
	}

	.cancel-btn {
		padding: 0.6rem 0.95rem;
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		font-weight: 500;
		cursor: pointer;
	}

	.submit-btn {
		padding: 0.6rem 1.15rem;
		background: var(--accent);
		color: #ffffff;
		border: none;
		border-radius: var(--radius-sm);
		font-weight: 600;
		cursor: pointer;
		transition: opacity 0.15s;
	}

	.submit-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.text-danger-btn {
		background: transparent;
		border: none;
		color: var(--danger);
		font-size: 0.875rem;
		cursor: pointer;
		padding: 0.4rem 0.5rem;
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.text-danger-btn:hover {
		opacity: 0.8;
	}

	.danger-btn {
		padding: 0.6rem 1.15rem;
		background: var(--danger);
		color: #ffffff;
		border: none;
		border-radius: var(--radius-sm);
		font-weight: 600;
		cursor: pointer;
	}

	.danger-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.delete-confirmation-box {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		padding: 0.5rem 0;
	}

	.delete-confirmation-box h3 {
		color: var(--danger);
		font-size: 1.1rem;
	}

	.delete-warning {
		font-size: 0.92rem;
		line-height: 1.45;
		margin: 0;
	}

	.delete-hint {
		font-size: 0.92rem;
		color: var(--muted);
		margin: 0;
	}

	.confirm-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.6rem;
		margin-top: 0.5rem;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border-width: 0;
	}
</style>
