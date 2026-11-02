export interface ToastItem {
	text: string;
	undo?: () => unknown | Promise<unknown>;
}

class ToastStore {
	current = $state<ToastItem | null>(null);
	private timer: ReturnType<typeof setTimeout> | null = null;

	show(text: string, undo?: () => unknown | Promise<unknown>, durationMs = 4500) {
		if (this.timer) {
			clearTimeout(this.timer);
			this.timer = null;
		}
		this.current = { text, undo };
		this.timer = setTimeout(() => {
			this.current = null;
			this.timer = null;
		}, durationMs);
	}

	clear() {
		if (this.timer) {
			clearTimeout(this.timer);
			this.timer = null;
		}
		this.current = null;
	}
}

export const toast = new ToastStore();
