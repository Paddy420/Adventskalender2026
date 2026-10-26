<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		as = 'li',
		onswipeleft,
		onswiperight,
		leftLabel = 'Erledigt',
		rightLabel = 'Löschen',
		leftColor = 'var(--accent)',
		rightColor = 'var(--danger)',
		threshold = 75,
		disabled = false,
		class: className = '',
		children
	}: {
		as?: 'li' | 'div';
		onswipeleft?: () => void | Promise<void>;
		onswiperight?: () => void | Promise<void>;
		leftLabel?: string;
		rightLabel?: string;
		leftColor?: string;
		rightColor?: string;
		threshold?: number;
		disabled?: boolean;
		class?: string;
		children: Snippet;
	} = $props();

	let containerEl = $state<HTMLElement | null>(null);
	let currentX = $state(0);
	let isSwiping = $state(false);
	let isTriggerReady = $state(false);
	let isCollapsing = $state(false);
	let lockDirection = $state<'horizontal' | 'vertical' | null>(null);
	let startX = 0;
	let startY = 0;
	let startTime = 0;
	let rowWidth = 320;
	let initialHeight = $state(0);

	// Scale and opacity of action icons based on drag offset
	const dragDistance = $derived(Math.abs(currentX));
	const isSwipingRight = $derived(currentX > 0);
	const isSwipingLeft = $derived(currentX < 0);

	const iconScale = $derived.by(() => {
		if (dragDistance < 10) return 0.7;
		if (isTriggerReady) return 1.15;
		const progress = Math.min(1, dragDistance / threshold);
		return 0.7 + progress * 0.35;
	});

	function preventNextClick() {
		const handler = (e: MouseEvent) => {
			e.stopPropagation();
			e.preventDefault();
		};
		window.addEventListener('click', handler, { capture: true, once: true });
		setTimeout(() => {
			window.removeEventListener('click', handler, { capture: true });
		}, 120);
	}

	function handleTouchStart(e: TouchEvent) {
		if (disabled || isCollapsing) return;
		if (e.touches.length !== 1) return;

		const touch = e.touches[0];
		startX = touch.clientX;
		startY = touch.clientY;
		startTime = Date.now();
		lockDirection = null;
		isSwiping = false;
		isTriggerReady = false;

		if (containerEl) {
			rowWidth = containerEl.offsetWidth || 320;
			initialHeight = containerEl.offsetHeight || 0;
		}
	}

	function handleTouchMove(e: TouchEvent) {
		if (disabled || isCollapsing) return;
		if (e.touches.length !== 1) return;

		const touch = e.touches[0];
		const deltaX = touch.clientX - startX;
		const deltaY = touch.clientY - startY;

		if (lockDirection === null) {
			if (Math.abs(deltaY) > 7 && Math.abs(deltaY) >= Math.abs(deltaX)) {
				lockDirection = 'vertical';
				return;
			}
			if (Math.abs(deltaX) > 7 && Math.abs(deltaX) > Math.abs(deltaY)) {
				lockDirection = 'horizontal';
				isSwiping = true;
			}
		}

		if (lockDirection === 'horizontal') {
			if (e.cancelable) {
				e.preventDefault();
			}

			let adjustedX = deltaX;

			// Add friction if dragging in a direction that has no action attached
			if (deltaX > 0 && !onswiperight) {
				adjustedX = deltaX * 0.15;
			} else if (deltaX < 0 && !onswipeleft) {
				adjustedX = deltaX * 0.15;
			} else if (Math.abs(deltaX) > threshold) {
				// Rubber-band resistance past threshold
				const overflow = Math.abs(deltaX) - threshold;
				const resisted = threshold + overflow * 0.35;
				adjustedX = deltaX > 0 ? resisted : -resisted;
			}

			currentX = adjustedX;
			const targetThreshold = Math.min(threshold, rowWidth * 0.35);
			isTriggerReady = Math.abs(adjustedX) >= targetThreshold &&
				((adjustedX > 0 && !!onswiperight) || (adjustedX < 0 && !!onswipeleft));
		}
	}

	async function handleTouchEnd() {
		if (disabled || isCollapsing || lockDirection !== 'horizontal') {
			lockDirection = null;
			isSwiping = false;
			currentX = 0;
			return;
		}

		const duration = Math.max(1, Date.now() - startTime);
		const distance = Math.abs(currentX);
		const velocity = distance / duration; // px per ms
		const targetThreshold = Math.min(threshold, rowWidth * 0.35);

		const willTrigger = (isTriggerReady || (distance >= 50 && velocity > 0.45)) &&
			((isSwipingRight && !!onswiperight) || (isSwipingLeft && !!onswipeleft));

		preventNextClick();

		if (willTrigger && isSwipingRight && onswiperight) {
			// Trigger Right action (complete)
			currentX = rowWidth + 40;
			isCollapsing = true;
			setTimeout(async () => {
				await onswiperight?.();
				// Reset after callback in case element is kept
				isCollapsing = false;
				currentX = 0;
				isSwiping = false;
			}, 240);
		} else if (willTrigger && isSwipingLeft && onswipeleft) {
			// Trigger Left action (delete)
			currentX = -rowWidth - 40;
			isCollapsing = true;
			setTimeout(async () => {
				await onswipeleft?.();
				isCollapsing = false;
				currentX = 0;
				isSwiping = false;
			}, 240);
		} else {
			// Snap back
			currentX = 0;
			isTriggerReady = false;
			setTimeout(() => {
				isSwiping = false;
			}, 250);
		}

		lockDirection = null;
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<svelte:element
	this={as}
	bind:this={containerEl}
	class="swipe-row-wrapper {className}"
	class:is-collapsing={isCollapsing}
	ontouchstart={handleTouchStart}
	ontouchmove={handleTouchMove}
	ontouchend={handleTouchEnd}
	ontouchcancel={handleTouchEnd}
	style={isCollapsing && initialHeight ? `--initial-height: ${initialHeight}px;` : ''}
>
	<!-- Underlay Actions -->
	<div class="swipe-underlay" aria-hidden="true">
		<!-- Left action (Green: Complete) -->
		{#if onswiperight}
			<div
				class="swipe-action left"
				class:active={isTriggerReady && isSwipingRight}
				class:visible={isSwipingRight && dragDistance > 5}
				style="background: {leftColor};"
			>
				<div class="action-content" style="transform: scale({iconScale});">
					<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
						<polyline points="20 6 9 17 4 12" />
					</svg>
					<span class="action-label">{leftLabel}</span>
				</div>
			</div>
		{/if}

		<!-- Right action (Red: Delete) -->
		{#if onswipeleft}
			<div
				class="swipe-action right"
				class:active={isTriggerReady && isSwipingLeft}
				class:visible={isSwipingLeft && dragDistance > 5}
				style="background: {rightColor};"
			>
				<div class="action-content" style="transform: scale({iconScale});">
					<span class="action-label">{rightLabel}</span>
					<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
						<polyline points="3 6 5 6 21 6" />
						<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
						<line x1="10" y1="11" x2="10" y2="17" />
						<line x1="14" y1="11" x2="14" y2="17" />
					</svg>
				</div>
			</div>
		{/if}
	</div>

	<!-- Sliding Foreground Content -->
	<div
		class="swipe-foreground"
		class:is-swiping={isSwiping}
		class:is-collapsing={isCollapsing}
		style="transform: translate3d({currentX}px, 0, 0);"
	>
		{@render children()}
	</div>
</svelte:element>

<style>
	.swipe-row-wrapper {
		position: relative;
		overflow: hidden;
		list-style: none;
		margin: 0;
		padding: 0;
		background: var(--card);
		border-top: 1px solid var(--line);
		transition: max-height 0.22s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease, margin 0.2s ease;
		max-height: 250px;
		user-select: none;
		-webkit-user-select: none;
	}

	.swipe-row-wrapper:first-child {
		border-top: none;
	}

	.swipe-row-wrapper.is-collapsing {
		max-height: 0 !important;
		opacity: 0 !important;
		border-top-color: transparent !important;
		margin-top: 0 !important;
		margin-bottom: 0 !important;
		pointer-events: none;
	}

	.swipe-underlay {
		position: absolute;
		inset: 0;
		display: flex;
		z-index: 1;
		pointer-events: none;
	}

	.swipe-action {
		position: absolute;
		top: 0;
		bottom: 0;
		display: flex;
		align-items: center;
		padding: 0 1.25rem;
		color: #ffffff;
		font-weight: 600;
		font-size: 0.88rem;
		opacity: 0;
		transition: opacity 0.15s ease;
	}

	.swipe-action.visible {
		opacity: 1;
	}

	.swipe-action.left {
		left: 0;
		width: 100%;
		justify-content: flex-start;
	}

	.swipe-action.right {
		right: 0;
		width: 100%;
		justify-content: flex-end;
	}

	.action-content {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		transition: transform 0.12s cubic-bezier(0.16, 1, 0.3, 1);
		will-change: transform;
	}

	.action-label {
		letter-spacing: 0.01em;
	}

	.swipe-action.active .action-content {
		font-weight: 700;
	}

	.swipe-foreground {
		position: relative;
		z-index: 2;
		width: 100%;
		min-height: 100%;
		background: var(--card);
		touch-action: pan-y;
		will-change: transform;
		transition: transform 0.24s cubic-bezier(0.175, 0.885, 0.32, 1.15);
		display: flex;
		align-items: stretch;
	}

	.swipe-foreground > :global(*) {
		flex: 1 1 auto;
		width: 100%;
	}

	.swipe-foreground.is-swiping {
		transition: none;
	}

	.swipe-foreground.is-collapsing {
		transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
	}
</style>
