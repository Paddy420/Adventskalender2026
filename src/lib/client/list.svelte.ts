import { DEFAULT_CATEGORY, guessCategory, normalizeName } from '#lib/categories.ts';
import type { ListItem, ListState, Op, ParsedItem, Product } from '#lib/types.ts';

const uuid = () =>
	typeof crypto.randomUUID === 'function'
		? crypto.randomUUID()
		: 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
				const r = (Math.random() * 16) | 0;
				return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
			});

/** Zerlegt eine Schnelleingabe wie "2 Paprika, Gouda" in Artikel. */
export function parseQuickInput(text: string): ParsedItem[] {
	return text
		.split(/[,;\n]+/)
		.map((s) => s.trim())
		.filter(Boolean)
		.map((s) => {
			const m = s.match(
				/^(\d+(?:[.,]\d+)?\s*(?:x|g|kg|ml|l|stk\.?|stück|pck\.?|packungen?|dosen?|flaschen?|becher|gläser|glas|bund)?)\s+(.+)$/i
			);
			const name = (m ? m[2] : s).trim();
			return { name: name.charAt(0).toUpperCase() + name.slice(1), qty: m ? m[1].trim() : '' };
		});
}

const stores = new Map<string, ListStore>();

export function getListStore(userId: string): ListStore {
	let s = stores.get(userId);
	if (!s) {
		s = new ListStore(userId);
		stores.set(userId, s);
	}
	return s;
}

export class ListStore {
	items = $state<ListItem[]>([]);
	products = $state<Product[]>([]);
	outbox = $state<Op[]>([]);
	online = $state(true);
	live = $state(false);
	loaded = $state(false);

	#server: ListState = { items: [], products: [] };
	#key: string;
	#flushing = false;
	#es: EventSource | null = null;
	#retry: ReturnType<typeof setInterval> | null = null;
	#started = false;

	constructor(userId: string) {
		this.#key = `hp:list:${userId}`;
	}

	get pending() {
		return this.outbox.length;
	}

	start() {
		if (this.#started) return () => {};
		this.#started = true;
		try {
			const saved = JSON.parse(localStorage.getItem(this.#key) ?? 'null');
			if (saved) {
				this.#server = saved.server ?? this.#server;
				this.outbox = saved.outbox ?? [];
				this.#rebuild();
				this.loaded = true;
			}
		} catch {
			/* kaputter Cache wird ignoriert */
		}
		window.addEventListener('online', this.#onOnline);
		window.addEventListener('offline', this.#onOffline);
		document.addEventListener('visibilitychange', this.#onVisible);
		this.#retry = setInterval(() => this.outbox.length && this.flush(), 15_000);
		this.#connect();
		void this.refresh();
		return () => {};
	}

	stop() {
		this.#started = false;
		window.removeEventListener('online', this.#onOnline);
		window.removeEventListener('offline', this.#onOffline);
		document.removeEventListener('visibilitychange', this.#onVisible);
		if (this.#retry) clearInterval(this.#retry);
		this.#es?.close();
	}

	#onOnline = () => {
		this.online = true;
		this.#connect();
		void this.flush().then(() => this.refresh());
	};
	#onOffline = () => {
		this.online = false;
		this.live = false;
	};
	#onVisible = () => {
		if (document.visibilityState === 'visible') {
			if (!this.#es || this.#es.readyState === EventSource.CLOSED) this.#connect();
			void this.flush().then(() => this.refresh());
		}
	};

	#connect() {
		this.#es?.close();
		const es = new EventSource('/api/events');
		this.#es = es;
		es.addEventListener('hello', () => {
			this.live = true;
			this.online = true;
			void this.refresh();
		});
		es.addEventListener('changed', () => void this.refresh());
		es.onerror = () => {
			this.live = false;
		};
	}

	#persist() {
		try {
			localStorage.setItem(this.#key, JSON.stringify({ server: this.#server, outbox: this.outbox }));
		} catch {
			/* Speicher voll o. ä. */
		}
	}

	/** Server-Zustand + noch nicht bestätigte lokale Operationen. */
	#rebuild() {
		const items = this.#server.items.map((i) => ({ ...i }));
		for (const op of this.outbox) applyLocal(items, op, this.#server.products);
		this.items = items;
		this.products = this.#server.products;
	}

	#handleResponse(res: Response) {
		if (res.status === 401) {
			location.href = '/login';
			throw new Error('unauthorized');
		}
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		return res.json() as Promise<ListState>;
	}

	async refresh() {
		if (this.#flushing) return;
		try {
			const state = await fetch('/api/list', { cache: 'no-store' }).then((r) => this.#handleResponse(r));
			this.#server = state;
			this.online = true;
			this.loaded = true;
			this.#rebuild();
			this.#persist();
			if (this.outbox.length) void this.flush();
		} catch {
			this.online = navigator.onLine && this.live;
		}
	}

	async flush() {
		if (this.#flushing || this.outbox.length === 0) return;
		this.#flushing = true;
		const batch = this.outbox.slice();
		try {
			const state = await fetch('/api/ops', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ops: batch })
			}).then((r) => this.#handleResponse(r));
			this.outbox = this.outbox.slice(batch.length);
			this.#server = state;
			this.online = true;
			this.loaded = true;
		} catch {
			this.online = false;
		} finally {
			this.#flushing = false;
			this.#rebuild();
			this.#persist();
		}
		if (this.online && this.outbox.length) void this.flush();
	}

	dispatch(...ops: Op[]) {
		this.outbox = [...this.outbox, ...ops];
		this.#rebuild();
		this.#persist();
		void this.flush();
	}

	/** Fügt Artikel hinzu; bereits offene werden nicht doppelt angelegt, gekaufte wieder geöffnet. */
	add(entries: ParsedItem[]): { added: string[]; existing: string[] } {
		const ops: Op[] = [];
		const added: string[] = [];
		const existing: string[] = [];
		const now = Date.now();
		for (const e of entries) {
			const name = e.name.trim();
			if (!name) continue;
			const norm = normalizeName(name);
			const found = this.items.find((i) => normalizeName(i.name) === norm);
			if (found && !found.checked) {
				existing.push(found.id);
				if (e.qty && e.qty !== found.qty) ops.push({ type: 'update', id: found.id, qty: e.qty, at: now });
				continue;
			}
			if (found && found.checked) {
				ops.push({ type: 'check', id: found.id, checked: false, at: now });
				if (e.qty !== undefined && e.qty !== found.qty) ops.push({ type: 'update', id: found.id, qty: e.qty, at: now });
				added.push(found.id);
				continue;
			}
			const id = uuid();
			ops.push({ type: 'add', id, name, qty: e.qty ?? '', category: e.category, at: now });
			added.push(id);
		}
		if (ops.length) this.dispatch(...ops);
		return { added, existing };
	}

	toggle(item: ListItem) {
		this.dispatch({ type: 'check', id: item.id, checked: !item.checked, at: Date.now() });
	}

	update(id: string, patch: { name?: string; qty?: string; category?: string }) {
		this.dispatch({ type: 'update', id, ...patch, at: Date.now() });
	}

	remove(...ids: string[]) {
		const at = Date.now();
		this.dispatch(...ids.map((id) => ({ type: 'delete' as const, id, at })));
	}

	suggestions(query: string, limit = 6): Product[] {
		const q = normalizeName(query);
		if (q.length < 1) return [];
		const open = new Set(this.items.filter((i) => !i.checked).map((i) => normalizeName(i.name)));
		const starts: Product[] = [];
		const contains: Product[] = [];
		for (const p of this.products) {
			const n = normalizeName(p.name);
			if (open.has(n) || n === q) continue;
			if (n.startsWith(q) || n.split(' ').some((w) => w.startsWith(q))) starts.push(p);
			else if (q.length >= 3 && n.includes(q)) contains.push(p);
		}
		return [...starts, ...contains].slice(0, limit);
	}

	get dueSuggestions(): Product[] {
		const open = new Set(this.items.filter((i) => !i.checked).map((i) => normalizeName(i.name)));
		const now = Date.now();
		return this.products.filter((p) => {
			const norm = normalizeName(p.name);
			if (open.has(norm)) return false;
			if (!p.isStaple && (p.timesBought || 0) < 2) return false;
			if (!p.lastBoughtAt) return true;
			const daysSince = Math.floor((now - p.lastBoughtAt) / 86400_000);
			if (p.intervalDays && p.intervalDays > 0) return daysSince >= p.intervalDays;
			return daysSince >= 7;
		});
	}

	async toggleStaple(name: string): Promise<boolean> {
		const norm = normalizeName(name);
		const prod = this.products.find((p) => normalizeName(p.name) === norm);
		const prev = prod?.isStaple;
		if (prod) prod.isStaple = !prod.isStaple;
		try {
			const res = await fetch('/api/products', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ action: 'toggle-staple', name })
			});
			if (res.ok) {
				const data = (await res.json()) as { state: ListState };
				this.#server = data.state;
				this.#rebuild();
				this.#persist();
				return true;
			}
		} catch {
			/* ignore */
		}
		if (prod && prev !== undefined) prod.isStaple = prev;
		return false;
	}

	async saveProduct(data: {
		name: string;
		originalName?: string;
		category?: string;
		isStaple?: boolean;
		intervalDays?: number | null;
		defaultQty?: string;
	}): Promise<boolean> {
		try {
			const res = await fetch('/api/products', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(data)
			});
			if (res.ok) {
				const resp = (await res.json()) as { state: ListState };
				this.#server = resp.state;
				this.#rebuild();
				this.#persist();
				return true;
			}
		} catch {
			/* ignore */
		}
		return false;
	}

	async deleteProduct(name: string): Promise<boolean> {
		const norm = normalizeName(name);
		const prev = this.products;
		this.products = this.products.filter((p) => normalizeName(p.name) !== norm);
		try {
			const res = await fetch('/api/products', {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name })
			});
			if (res.ok) {
				const resp = (await res.json()) as { state: ListState };
				this.#server = resp.state;
				this.#rebuild();
				this.#persist();
				return true;
			}
		} catch {
			/* ignore */
		}
		this.products = prev;
		return false;
	}
}

function applyLocal(items: ListItem[], op: Op, products: Product[]) {
	const idx = items.findIndex((i) => i.id === op.id);
	const item = idx >= 0 ? items[idx] : undefined;
	switch (op.type) {
		case 'add': {
			if (item) return;
			const norm = normalizeName(op.name);
			const known = products.find((p) => normalizeName(p.name) === norm);
			items.push({
				id: op.id,
				name: op.name,
				qty: op.qty ?? '',
				category: op.category ?? known?.category ?? guessCategory(op.name) ?? DEFAULT_CATEGORY,
				checked: false,
				checkedAt: null,
				createdBy: null,
				createdAt: op.at,
				updatedAt: op.at
			});
			return;
		}
		case 'update':
			if (!item) return;
			if (op.name !== undefined) item.name = op.name;
			if (op.qty !== undefined) item.qty = op.qty;
			if (op.category !== undefined) item.category = op.category;
			item.updatedAt = op.at;
			return;
		case 'check':
			if (!item) return;
			item.checked = op.checked;
			item.checkedAt = op.checked ? op.at : null;
			item.updatedAt = op.at;
			return;
		case 'delete':
			if (idx >= 0) items.splice(idx, 1);
			return;
	}
}
