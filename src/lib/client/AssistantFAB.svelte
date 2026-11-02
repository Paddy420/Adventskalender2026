<script lang="ts">
	import { page } from '$app/state';
	import { assistant } from './assistant.svelte.ts';

	let isSpaceDown = $state(false);

	const hasComposer = $derived(page.url.pathname === '/');

	function isInputElement(el: Element | null): boolean {
		if (!el) return false;
		const tag = el.tagName.toLowerCase();
		return tag === 'input' || tag === 'textarea' || tag === 'select' || (el as HTMLElement).isContentEditable;
	}

	function handleGlobalKeyDown(e: KeyboardEvent) {
		if (isInputElement(document.activeElement)) return;

		// Space push-to-talk / toggle shortcut
		if (e.code === 'Space' && !e.repeat && !isSpaceDown) {
			isSpaceDown = true;
			e.preventDefault();
			if (!assistant.isOpen) {
				assistant.open();
			}
			void assistant.startRecording();
		}

		// Alt+A or Ctrl+Space toggle assistant
		if ((e.altKey && e.code === 'KeyA') || (e.ctrlKey && e.code === 'Space')) {
			e.preventDefault();
			assistant.toggle();
		}
	}

	function handleGlobalKeyUp(e: KeyboardEvent) {
		if (e.code === 'Space' && isSpaceDown) {
			isSpaceDown = false;
			e.preventDefault();
			if (assistant.status === 'recording') {
				void assistant.stopRecording();
			}
		}
	}

	function handleClick() {
		if (!assistant.isOpen) {
			assistant.open();
		} else if (assistant.status === 'recording') {
			void assistant.stopRecording();
		} else {
			void assistant.toggleRecording();
		}
	}
</script>

<svelte:window onkeydown={handleGlobalKeyDown} onkeyup={handleGlobalKeyUp} />

<button
	type="button"
	class="assistant-fab"
	class:has-composer={hasComposer}
	class:is-recording={assistant.status === 'recording'}
	class:is-processing={assistant.status === 'processing'}
	class:is-open={assistant.isOpen}
	onclick={handleClick}
	title={assistant.status === 'recording'
		? 'Aufnahme stoppen (oder Leertaste loslassen)'
		: 'KI-Assistent öffnen (Leertaste halten oder Klick)'}
	aria-label="KI-Assistent"
>
	<!-- Pulse ripple waves when recording -->
	{#if assistant.status === 'recording'}
		<span class="fab-pulse-ring"></span>
	{/if}

	<div class="fab-content">
		{#if assistant.status === 'recording'}
			<!-- Recording mic icon -->
			<svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24">
				<path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z"/>
				<path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/>
			</svg>
		{:else if assistant.status === 'processing'}
			<!-- Spinning sparkles -->
			<span class="fab-spinner">✨</span>
		{:else}
			<!-- Sparkles & Mic -->
			<span class="fab-icon">✨</span>
		{/if}
	</div>
</button>

<style>
	.assistant-fab {
		position: fixed;
		right: 1rem;
		bottom: calc(var(--bottom-nav-h) + env(safe-area-inset-bottom) + 0.9rem);
		width: 48px;
		height: 48px;
		border-radius: 50%;
		border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
		background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 80%, #000));
		color: #ffffff;
		box-shadow: 0 4px 16px color-mix(in srgb, var(--accent) 45%, transparent), var(--shadow-md);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 40;
		cursor: pointer;
		padding: 0;
		transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s, background 0.2s, bottom 0.2s;
	}

	.assistant-fab.has-composer {
		bottom: calc(var(--bottom-nav-h) + env(safe-area-inset-bottom) + 4.2rem);
	}

	@media (min-width: 641px) {
		.assistant-fab {
			right: 1.5rem;
			bottom: 1.5rem;
			width: 56px;
			height: 56px;
		}
		.assistant-fab.has-composer {
			bottom: 1.5rem;
		}
	}

	.assistant-fab:hover {
		transform: scale(1.06);
	}

	.assistant-fab:active {
		transform: scale(0.94);
	}

	.assistant-fab.is-recording {
		background: linear-gradient(135deg, var(--danger), #a82315);
		border-color: color-mix(in srgb, var(--danger) 50%, #fff);
		box-shadow: 0 0 20px rgba(239, 68, 68, 0.6), var(--shadow-md);
		animation: fabThrob 1.2s infinite ease-in-out;
	}

	.fab-content {
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.35rem;
		position: relative;
		z-index: 2;
	}

	.fab-icon {
		display: inline-block;
		transition: transform 0.2s;
	}

	.assistant-fab:hover .fab-icon {
		transform: rotate(15deg) scale(1.1);
	}

	.fab-spinner {
		display: inline-block;
		animation: spin 1.5s linear infinite;
	}

	.fab-pulse-ring {
		position: absolute;
		inset: -8px;
		border-radius: 50%;
		border: 2px solid var(--danger);
		animation: pulseExpand 1.5s cubic-bezier(0.215, 0.61, 0.355, 1) infinite;
		pointer-events: none;
	}

	@keyframes pulseExpand {
		0% {
			transform: scale(0.8);
			opacity: 0.9;
		}
		100% {
			transform: scale(1.5);
			opacity: 0;
		}
	}

	@keyframes fabThrob {
		0%, 100% {
			transform: scale(1);
		}
		50% {
			transform: scale(1.08);
		}
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
