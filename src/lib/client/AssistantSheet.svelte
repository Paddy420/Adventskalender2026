<script lang="ts">
	import { tick } from 'svelte';
	import { assistant } from './assistant.svelte.ts';
	import IngredientsCard from './cards/IngredientsCard.svelte';
	import RescheduleCard from './cards/RescheduleCard.svelte';
	import RecipeCard from './cards/RecipeCard.svelte';
	import ActionCard from './cards/ActionCard.svelte';
	import { sheetDismiss } from './gestures/index.ts';

	let inputText = $state('');
	let messagesContainer: HTMLElement | null = $state(null);
	let inputEl: HTMLInputElement | null = $state(null);

	// Auto-scroll when messages update
	$effect(() => {
		if (assistant.messages.length > 0 || assistant.status === 'processing') {
			void tick().then(() => {
				if (messagesContainer) {
					messagesContainer.scrollTop = messagesContainer.scrollHeight;
				}
			});
		}
	});

	// Focus input when sheet opens
	$effect(() => {
		if (assistant.isOpen && assistant.status === 'idle') {
			void tick().then(() => {
				inputEl?.focus();
			});
		}
	});

	async function handleSubmit(e?: Event) {
		e?.preventDefault();
		const text = inputText.trim();
		if (!text) return;
		inputText = '';
		await assistant.sendMessage(text);
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			assistant.close();
		}
	}

	function handleQuickPrompt(prompt: string) {
		inputText = prompt;
		void handleSubmit();
	}

	function formatDuration(sec: number): string {
		const m = Math.floor(sec / 60);
		const s = sec % 60;
		return `${m}:${s.toString().padStart(2, '0')}`;
	}
</script>

<svelte:window onkeydown={handleKeyDown} />

{#if assistant.isOpen}
	<div
		class="backdrop"
		onclick={(e) => {
			if (e.target === e.currentTarget) assistant.close();
		}}
		role="presentation"
	>
		<div
			class="sheet-container"
			use:sheetDismiss={{ ondismiss: () => assistant.close() }}
			role="dialog"
			aria-modal="true"
			aria-label="KI-Assistent"
		>
			<div class="sheet-drag-handle" aria-hidden="true"></div>
			<!-- Header -->
			<div class="sheet-header">
				<div class="header-left">
					<div class="bot-badge">
						<span class="sparkle">✨</span>
					</div>
					<div>
						<h3 class="sheet-title">Haushalts-Assistent</h3>
						<span class="sheet-status">
							{#if assistant.status === 'recording'}
								<span class="status-dot rec"></span> Aufnahme läuft...
							{:else if assistant.status === 'processing'}
								<span class="status-dot proc"></span> Verarbeitet...
							{:else}
								<span class="status-dot idle"></span> Bereit (Sprache & Text)
							{/if}
						</span>
					</div>
				</div>

				<div class="header-right">
					{#if assistant.messages.length > 0}
						<button
							type="button"
							class="icon-btn"
							title="Verlauf leeren"
							aria-label="Verlauf leeren"
							onclick={() => assistant.clearHistory()}
						>
							<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18">
								<polyline points="3 6 5 6 21 6" />
								<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
							</svg>
						</button>
					{/if}
					<button
						type="button"
						class="icon-btn close-btn"
						title="Schließen (Esc)"
						aria-label="Schließen"
						onclick={() => assistant.close()}
					>
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
							<line x1="18" y1="6" x2="6" y2="18" />
							<line x1="6" y1="6" x2="18" y2="18" />
						</svg>
					</button>
				</div>
			</div>

			<!-- Messages History -->
			<div class="sheet-messages" bind:this={messagesContainer}>
				{#if assistant.messages.length === 0}
					<div class="empty-state">
						<div class="empty-icon">✨</div>
						<h4>Wie kann ich helfen?</h4>
						<p>Ich kann Artikel auf die Einkaufsliste setzen, den Essensplan anpassen oder neue Rezepte aufnehmen.</p>
						<div class="prompt-chips">
							<button type="button" class="chip" onclick={() => handleQuickPrompt('2 Gurken und Hafermilch auf die Liste')}>
								🛒 2 Gurken & Hafermilch auf die Liste
							</button>
							<button type="button" class="chip" onclick={() => handleQuickPrompt('Am Mittwoch essen wir Pizza, verschiebe den Plan um einen Tag')}>
								📅 Mi Pizza essen, Plan um 1 Tag schieben
							</button>
							<button type="button" class="chip" onclick={() => handleQuickPrompt('Was steht heute und morgen auf dem Essensplan?')}>
								🍽️ Was steht heute & morgen auf dem Plan?
							</button>
						</div>
					</div>
				{:else}
					{#each assistant.messages as msg (msg.id)}
						<div class="message-row {msg.role}">
							<div class="message-bubble" class:has-cards={!!msg.cards?.length}>
								<div class="message-text">
									{msg.text}
								</div>

								<!-- Action Undo Button directly on message if available -->
								{#if msg.role === 'assistant' && msg.undoId && !msg.cards?.some((c) => 'undoId' in c && c.undoId === msg.undoId)}
									<div class="undo-bar">
										<button
											type="button"
											class="undo-action-btn"
											class:is-undone={msg.undone}
											disabled={msg.undone}
											onclick={() => assistant.undo(msg.undoId!, msg.id)}
										>
											{msg.undone ? '✓ Rückgängig gemacht' : '↩ Rückgängig'}
										</button>
									</div>
								{/if}

								<!-- Interactive Cards -->
								{#if msg.cards && msg.cards.length > 0}
									<div class="cards-container">
										{#each msg.cards as card (card.id)}
											{#if card.type === 'ingredients'}
												<IngredientsCard {card} />
											{:else if card.type === 'reschedule'}
												<RescheduleCard {card} messageId={msg.id} />
											{:else if card.type === 'recipe'}
												<RecipeCard {card} />
											{:else if card.type === 'action'}
												<ActionCard {card} messageId={msg.id} />
											{/if}
										{/each}
									</div>
								{/if}

								<!-- Meta footer (TTS button) -->
								{#if msg.role === 'assistant'}
									<div class="message-footer">
										<button
											type="button"
											class="tts-btn"
											class:is-speaking={assistant.speakingMessageId === msg.id}
											title={assistant.speakingMessageId === msg.id ? 'Stoppen' : 'Vorlesen'}
											aria-label="Vorlesen"
											onclick={() => assistant.speak(msg.text, msg.id)}
										>
											{#if assistant.speakingMessageId === msg.id}
												<span class="speaking-waves">🔊 Vorlesen stoppen</span>
											{:else}
												<span>🔊</span>
											{/if}
										</button>
									</div>
								{/if}
							</div>
						</div>
					{/each}
				{/if}

				{#if assistant.status === 'processing'}
					<div class="message-row assistant">
						<div class="message-bubble processing-bubble">
							<span class="typing-indicator">
								<span></span><span></span><span></span>
							</span>
							<span class="processing-text">Verarbeite Anfrage...</span>
						</div>
					</div>
				{/if}

				{#if assistant.errorMessage}
					<div class="error-banner">
						<span>⚠️ {assistant.errorMessage}</span>
					</div>
				{/if}
			</div>

			<!-- Bottom Input Area -->
			<div class="sheet-footer">
				{#if assistant.status === 'recording'}
					<!-- Live Voice Recording Bar -->
					<div class="recording-bar">
						<button
							type="button"
							class="cancel-rec-btn"
							title="Aufnahme abbrechen"
							onclick={() => assistant.cancelRecording()}
						>
							✕
						</button>

						<div class="waveform-box">
							<div class="rec-time">{formatDuration(assistant.recordingDuration)}</div>
							<div class="wave-bars">
								{#each [0.4, 0.7, 1.0, 0.6, 0.9, 0.5, 0.8, 0.3] as bar, i (i)}
									<span
										class="bar"
										style="transform: scaleY({Math.max(0.2, Math.min(1.5, assistant.audioLevel * 2.5 * bar))})"
									></span>
								{/each}
							</div>
							<span class="rec-label">Sprechen...</span>
						</div>

						<button
							type="button"
							class="stop-rec-btn primary"
							title="Aufnahme senden"
							onclick={() => assistant.stopRecording()}
						>
							<svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
								<path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"/>
							</svg>
						</button>
					</div>
				{:else}
					<!-- Standard Text & Mic Bar -->
					<form class="input-form" onsubmit={handleSubmit}>
						<button
							type="button"
							class="mic-btn"
							title="Sprachaufnahme starten"
							aria-label="Mikrofon"
							onclick={() => assistant.startRecording()}
						>
							<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
								<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
								<path d="M19 10v2a7 7 0 0 1-14 0v-2" />
								<line x1="12" y1="19" x2="12" y2="22" />
							</svg>
						</button>

						<input
							type="text"
							bind:this={inputEl}
							bind:value={inputText}
							placeholder="Nachricht eingeben oder diktieren..."
							disabled={assistant.status === 'processing'}
						/>

						<button
							type="submit"
							class="send-btn primary"
							disabled={!inputText.trim() || assistant.status === 'processing'}
							title="Senden"
							aria-label="Senden"
						>
							<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18">
								<line x1="22" y1="2" x2="11" y2="13" />
								<polygon points="22 2 15 22 11 13 2 9 22 2" />
							</svg>
						</button>
					</form>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		background: rgba(0, 0, 0, 0.45);
		backdrop-filter: blur(4px);
		-webkit-backdrop-filter: blur(4px);
		z-index: 999;
		display: flex;
		justify-content: center;
		align-items: flex-end;
		animation: fadeIn 0.18s ease-out;
	}

	@media (min-width: 640px) {
		.backdrop {
			align-items: center;
			padding: 1rem;
		}
	}

	.sheet-container {
		width: 100%;
		max-width: 560px;
		height: 85vh;
		max-height: 720px;
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: 20px 20px 0 0;
		display: flex;
		flex-direction: column;
		box-shadow: var(--shadow-md);
		overflow: hidden;
		animation: slideUp 0.22s cubic-bezier(0.16, 1, 0.3, 1);
	}

	@media (min-width: 640px) {
		.sheet-container {
			border-radius: 20px;
			height: 80vh;
		}
	}

	.sheet-drag-handle {
		width: 38px;
		height: 4px;
		border-radius: 999px;
		background: var(--line);
		margin: 0.5rem auto 0.2rem;
		flex-shrink: 0;
	}

	.sheet-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.85rem 1rem;
		border-bottom: 1px solid var(--line);
		background: color-mix(in srgb, var(--card) 95%, transparent);
	}

	.header-left {
		display: flex;
		align-items: center;
		gap: 0.65rem;
	}

	.bot-badge {
		width: 36px;
		height: 36px;
		border-radius: 12px;
		background: linear-gradient(135deg, var(--accent-soft), var(--surface-subtle));
		border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--line));
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.15rem;
	}

	.sheet-title {
		font-size: 1.02rem;
		font-weight: 700;
		margin: 0;
		line-height: 1.2;
	}

	.sheet-status {
		font-size: 0.75rem;
		color: var(--muted);
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}

	.status-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--accent);
	}

	.status-dot.rec {
		background: var(--danger);
		animation: pulseRec 1s infinite alternate;
	}

	.status-dot.proc {
		background: #f59e0b;
	}

	.header-right {
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}

	.icon-btn {
		background: none;
		border: none;
		color: var(--muted);
		padding: 0.45rem;
		border-radius: 8px;
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.icon-btn:hover {
		color: var(--text);
		background: var(--surface-subtle);
	}

	.sheet-messages {
		flex: 1;
		overflow-y: auto;
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
		scroll-behavior: smooth;
	}

	.empty-state {
		margin: auto 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		padding: 1.5rem 0.5rem;
	}

	.empty-icon {
		font-size: 2.5rem;
		margin-bottom: 0.5rem;
	}

	.empty-state h4 {
		margin: 0 0 0.35rem;
		font-size: 1.15rem;
		font-weight: 700;
	}

	.empty-state p {
		margin: 0 0 1.25rem;
		color: var(--muted);
		font-size: 0.88rem;
		max-width: 380px;
		line-height: 1.4;
	}

	.prompt-chips {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		width: 100%;
		max-width: 380px;
	}

	.chip {
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		border-radius: 12px;
		padding: 0.55rem 0.75rem;
		font-size: 0.82rem;
		text-align: left;
		cursor: pointer;
		font-weight: 500;
		color: var(--text);
		transition: background 0.15s, border-color 0.15s;
	}

	.chip:hover {
		background: var(--card);
		border-color: var(--accent);
	}

	.message-row {
		display: flex;
		width: 100%;
	}

	.message-row.user {
		justify-content: flex-end;
	}

	.message-row.assistant {
		justify-content: flex-start;
	}

	.message-bubble {
		max-width: 86%;
		border-radius: 16px;
		padding: 0.65rem 0.85rem;
		font-size: 0.92rem;
		line-height: 1.42;
		word-break: break-word;
	}

	.message-row.user .message-bubble {
		background: var(--accent);
		color: #ffffff;
		border-bottom-right-radius: 4px;
	}

	.message-row.assistant .message-bubble {
		background: var(--surface-subtle);
		color: var(--text);
		border: 1px solid var(--line);
		border-bottom-left-radius: 4px;
	}

	.message-bubble.has-cards {
		width: 100%;
		max-width: 95%;
	}

	.cards-container {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		margin-top: 0.4rem;
	}

	.undo-bar {
		margin-top: 0.4rem;
	}

	.undo-action-btn {
		background: var(--card);
		border: 1px solid var(--line);
		color: var(--danger);
		font-size: 0.78rem;
		font-weight: 600;
		padding: 0.2rem 0.5rem;
		border-radius: 6px;
		cursor: pointer;
	}

	.undo-action-btn.is-undone {
		color: var(--muted);
		background: transparent;
		border-color: transparent;
		cursor: default;
	}

	.message-footer {
		display: flex;
		justify-content: flex-end;
		margin-top: 0.35rem;
	}

	.tts-btn {
		background: none;
		border: none;
		padding: 0.2rem 0.4rem;
		font-size: 0.85rem;
		color: var(--muted);
		cursor: pointer;
		border-radius: 6px;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}

	.tts-btn.is-speaking {
		color: var(--accent);
		font-weight: 600;
	}

	.processing-bubble {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.6rem 0.8rem;
	}

	.processing-text {
		font-size: 0.84rem;
		color: var(--muted);
	}

	.typing-indicator {
		display: inline-flex;
		gap: 4px;
	}

	.typing-indicator span {
		width: 6px;
		height: 6px;
		background: var(--accent);
		border-radius: 50%;
		animation: blink 1.2s infinite ease-in-out both;
	}

	.typing-indicator span:nth-child(2) {
		animation-delay: 0.2s;
	}

	.typing-indicator span:nth-child(3) {
		animation-delay: 0.4s;
	}

	.error-banner {
		background: var(--danger-soft);
		color: var(--danger);
		padding: 0.5rem 0.75rem;
		border-radius: 10px;
		font-size: 0.84rem;
		font-weight: 500;
	}

	.sheet-footer {
		padding: 0.75rem 1rem calc(0.75rem + env(safe-area-inset-bottom));
		border-top: 1px solid var(--line);
		background: var(--card);
	}

	.input-form {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.input-form input {
		flex: 1;
		font-size: 0.95rem;
		padding: 0.6rem 0.8rem;
	}

	.mic-btn,
	.send-btn {
		width: 42px;
		height: 42px;
		border-radius: 12px;
		padding: 0;
		flex-shrink: 0;
	}

	.mic-btn {
		background: var(--surface-subtle);
		border: 1px solid var(--line);
		color: var(--text);
	}

	.mic-btn:hover {
		background: var(--card);
		border-color: var(--accent);
		color: var(--accent);
	}

	.recording-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		background: var(--surface-subtle);
		border: 1px solid color-mix(in srgb, var(--danger) 40%, var(--line));
		border-radius: 14px;
		padding: 0.4rem 0.6rem;
		animation: pulseRecBorder 2s infinite ease-in-out;
	}

	.cancel-rec-btn {
		width: 36px;
		height: 36px;
		border-radius: 50%;
		border: 1px solid var(--line);
		background: var(--card);
		color: var(--muted);
		font-weight: 700;
		padding: 0;
	}

	.waveform-box {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		flex: 1;
		justify-content: center;
	}

	.rec-time {
		font-family: monospace;
		font-weight: 700;
		font-size: 0.9rem;
		color: var(--danger);
	}

	.wave-bars {
		display: flex;
		align-items: center;
		gap: 3px;
		height: 24px;
	}

	.wave-bars .bar {
		width: 3.5px;
		height: 18px;
		background: var(--danger);
		border-radius: 3px;
		transition: transform 0.08s ease-out;
		transform-origin: center;
	}

	.rec-label {
		font-size: 0.82rem;
		color: var(--muted);
		font-weight: 500;
	}

	.stop-rec-btn {
		width: 40px;
		height: 40px;
		border-radius: 50%;
		padding: 0;
		background: var(--accent);
	}

	@keyframes fadeIn {
		from { opacity: 0; }
		to { opacity: 1; }
	}

	@keyframes slideUp {
		from { transform: translateY(100%); }
		to { transform: translateY(0); }
	}

	@keyframes blink {
		0%, 80%, 100% { transform: scale(0); opacity: 0.4; }
		40% { transform: scale(1); opacity: 1; }
	}

	@keyframes pulseRec {
		from { opacity: 0.5; }
		to { opacity: 1; }
	}

	@keyframes pulseRecBorder {
		0% { border-color: var(--line); }
		50% { border-color: var(--danger); }
		100% { border-color: var(--line); }
	}
</style>
