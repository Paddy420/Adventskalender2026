export interface SheetDismissOptions {
	ondismiss: () => void;
	threshold?: number;
	handleOnly?: boolean;
}

export function sheetDismiss(node: HTMLElement, options: SheetDismissOptions) {
	let startY = 0;
	let startX = 0;
	let currentY = 0;
	let startTime = 0;
	let isTracking = false;
	let isDismissing = false;
	let lockDirection: 'vertical' | 'horizontal' | null = null;

	const threshold = options.threshold ?? 100;

	// Find the backdrop element if available
	function getBackdrop(): HTMLElement | null {
		const prev = node.previousElementSibling;
		if (prev && (prev.classList.contains('sheet-backdrop') || prev.classList.contains('backdrop'))) {
			return prev as HTMLElement;
		}
		const parent = node.parentElement;
		if (parent && parent.classList.contains('backdrop')) {
			return parent;
		}
		return null;
	}

	function onTouchStart(e: TouchEvent) {
		if (isDismissing) return;
		if (e.touches.length !== 1) return;

		const touch = e.touches[0];
		const target = e.target as HTMLElement | null;

		// If handleOnly is requested, verify target is handle or header
		if (options.handleOnly) {
			const isHandleOrHeader = !!target?.closest('.sheet-handle, .sheet-header, .header');
			if (!isHandleOrHeader) return;
		} else {
			// Don't intercept if user is typing in an input/textarea/select
			if (target?.closest('input, textarea, select, button')) {
				const isHandleOrHeader = !!target.closest('.sheet-handle, .sheet-header');
				if (!isHandleOrHeader) return;
			}

			// Don't intercept if internal scroll container is not at top
			if (node.scrollTop > 0) return;
			const scrollableParent = target?.closest('.messages-list, .sheet-body, .stack');
			if (scrollableParent && scrollableParent.scrollTop > 0) return;
		}

		startY = touch.clientY;
		startX = touch.clientX;
		currentY = startY;
		startTime = Date.now();
		isTracking = true;
		lockDirection = null;
		node.style.transition = 'none';
	}

	function onTouchMove(e: TouchEvent) {
		if (!isTracking || isDismissing) return;
		if (e.touches.length !== 1) return;

		const touch = e.touches[0];
		const deltaY = touch.clientY - startY;
		const deltaX = touch.clientX - startX;

		if (lockDirection === null) {
			if (Math.abs(deltaX) > 8 && Math.abs(deltaX) > Math.abs(deltaY)) {
				lockDirection = 'horizontal';
				isTracking = false;
				node.style.transform = '';
				return;
			}
			if (deltaY > 6 && Math.abs(deltaY) > Math.abs(deltaX)) {
				lockDirection = 'vertical';
			} else if (deltaY < -6) {
				// User is scrolling upwards (into content)
				lockDirection = 'vertical';
				isTracking = false;
				return;
			}
		}

		if (lockDirection === 'vertical' && deltaY > 0) {
			// Check if container was scrolled down
			if (node.scrollTop > 0) {
				isTracking = false;
				node.style.transform = '';
				return;
			}

			if (e.cancelable) {
				e.preventDefault();
			}

			currentY = touch.clientY;
			// Apply a smooth damping curve so it feels elastic
			const translateY = Math.max(0, deltaY);
			node.style.transform = `translate3d(0, ${translateY}px, 0)`;

			const backdrop = getBackdrop();
			if (backdrop) {
				const opacity = Math.max(0.1, 1 - translateY / 400);
				backdrop.style.opacity = String(opacity);
			}
		}
	}

	function onTouchEnd(e: TouchEvent) {
		if (!isTracking || isDismissing) return;
		isTracking = false;

		const deltaY = currentY - startY;
		const duration = Math.max(1, Date.now() - startTime);
		const velocity = deltaY / duration; // px per ms

		const backdrop = getBackdrop();

		if (deltaY > threshold || (deltaY > 40 && velocity > 0.45)) {
			// Trigger dismiss
			isDismissing = true;
			node.style.transition = 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)';
			node.style.transform = 'translate3d(0, 100%, 0)';
			if (backdrop) {
				backdrop.style.transition = 'opacity 0.2s ease-out';
				backdrop.style.opacity = '0';
			}

			setTimeout(() => {
				options.ondismiss();
				// Reset after callback
				setTimeout(() => {
					isDismissing = false;
					node.style.transform = '';
					node.style.transition = '';
					if (backdrop) {
						backdrop.style.opacity = '';
						backdrop.style.transition = '';
					}
				}, 100);
			}, 200);
		} else {
			// Snap back up
			node.style.transition = 'transform 0.24s cubic-bezier(0.16, 1, 0.3, 1)';
			node.style.transform = '';
			if (backdrop) {
				backdrop.style.transition = 'opacity 0.2s ease-out';
				backdrop.style.opacity = '';
			}
			setTimeout(() => {
				node.style.transition = '';
				if (backdrop) backdrop.style.transition = '';
			}, 240);
		}
	}

	node.addEventListener('touchstart', onTouchStart, { passive: true });
	window.addEventListener('touchmove', onTouchMove, { passive: false });
	window.addEventListener('touchend', onTouchEnd, { passive: true });
	window.addEventListener('touchcancel', onTouchEnd, { passive: true });

	return {
		update(newOptions: SheetDismissOptions) {
			options = newOptions;
		},
		destroy() {
			node.removeEventListener('touchstart', onTouchStart);
			window.removeEventListener('touchmove', onTouchMove);
			window.removeEventListener('touchend', onTouchEnd);
			window.removeEventListener('touchcancel', onTouchEnd);
		}
	};
}
