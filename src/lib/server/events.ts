// In-Memory-Pub/Sub für Server-Sent Events (ein Prozess reicht für einen Haushalt).
type Listener = (event: string, data: unknown) => void;

const listeners = new Map<string, Set<Listener>>();

export function subscribe(householdId: string, fn: Listener): () => void {
	let set = listeners.get(householdId);
	if (!set) listeners.set(householdId, (set = new Set()));
	set.add(fn);
	return () => {
		set!.delete(fn);
		if (set!.size === 0) listeners.delete(householdId);
	};
}

export function publish(householdId: string, event: string, data: unknown = {}) {
	for (const fn of listeners.get(householdId) ?? []) {
		try {
			fn(event, data);
		} catch {
			/* ignore broken listeners */
		}
	}
}
