import type {
	AssistantApiResponse,
	AssistantCard,
	ChatMessage,
	IngredientItem,
	RecipeDraft
} from '#lib/assistant-types.ts';
import { Recorder, recorderSupported, speakText, stopSpeaking } from './voice.ts';
import { getListStore } from './list.svelte.ts';

const STORAGE_KEY = 'hp:assistant:history';

function generateId(): string {
	return typeof crypto !== 'undefined' && crypto.randomUUID
		? crypto.randomUUID()
		: Math.random().toString(36).substring(2, 11);
}

export class AssistantStore {
	isOpen = $state(false);
	status = $state<'idle' | 'recording' | 'processing' | 'error'>('idle');
	audioLevel = $state(0);
	recordingDuration = $state(0);
	messages = $state<ChatMessage[]>([]);
	errorMessage = $state<string | null>(null);
	speakingMessageId = $state<string | null>(null);
	userId = $state<string | null>(null);

	#recorder: Recorder | null = null;
	#durationTimer: ReturnType<typeof setInterval> | null = null;
	#cancelTts: (() => void) | null = null;

	constructor() {
		this.#loadHistory();
	}

	setUserId(id: string | null) {
		this.userId = id;
	}

	open() {
		this.isOpen = true;
	}

	close() {
		if (this.status === 'recording') {
			this.cancelRecording();
		}
		this.stopSpeaking();
		this.isOpen = false;
	}

	toggle() {
		if (this.isOpen) {
			this.close();
		} else {
			this.open();
		}
	}

	#loadHistory() {
		if (typeof window === 'undefined') return;
		try {
			const saved = localStorage.getItem(STORAGE_KEY);
			if (saved) {
				const parsed = JSON.parse(saved);
				if (Array.isArray(parsed)) {
					this.messages = parsed.slice(-50); // limit to last 50 messages
				}
			}
		} catch (e) {
			console.warn('Failed to load assistant history:', e);
		}
	}

	#saveHistory() {
		if (typeof window === 'undefined') return;
		try {
			// Strip audioBlob and non-serializable fields before saving
			const serializable = this.messages.map((m) => ({
				id: m.id,
				role: m.role,
				text: m.text,
				timestamp: m.timestamp,
				status: m.status,
				cards: m.cards,
				undoId: m.undoId,
				undone: m.undone
			}));
			localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
		} catch (e) {
			console.warn('Failed to save assistant history:', e);
		}
	}

	clearHistory() {
		this.stopSpeaking();
		this.messages = [];
		this.errorMessage = null;
		if (typeof window !== 'undefined') {
			localStorage.removeItem(STORAGE_KEY);
		}
	}

	async startRecording(): Promise<boolean> {
		if (!recorderSupported()) {
			this.errorMessage = 'Audioaufnahme wird von diesem Browser leider nicht unterstützt.';
			this.status = 'error';
			return false;
		}

		this.stopSpeaking();
		this.errorMessage = null;
		this.audioLevel = 0;
		this.recordingDuration = 0;
		this.#recorder = new Recorder();

		try {
			await this.#recorder.start({
				maxMs: 45_000,
				silenceTimeoutMs: 2200,
				onVolume: (lvl) => {
					this.audioLevel = lvl;
				},
				onAutoStop: () => {
					void this.stopRecording();
				}
			});

			this.status = 'recording';
			this.#durationTimer = setInterval(() => {
				this.recordingDuration += 1;
			}, 1000);
			return true;
		} catch (err) {
			console.error('Failed to start voice recorder:', err);
			this.status = 'error';
			this.errorMessage = 'Mikrofon-Zugriff wurde verweigert oder ist nicht verfügbar.';
			return false;
		}
	}

	cancelRecording() {
		if (this.#durationTimer) {
			clearInterval(this.#durationTimer);
			this.#durationTimer = null;
		}
		if (this.#recorder) {
			this.#recorder.cancel();
			this.#recorder = null;
		}
		this.status = 'idle';
		this.audioLevel = 0;
		this.recordingDuration = 0;
	}

	#getRecentHistory(): Array<{ role: 'user' | 'assistant'; text: string }> {
		return this.messages
			.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.status === 'done' && m.text.trim())
			.slice(-6)
			.map((m) => {
				let text = m.text;
				if (m.role === 'assistant' && m.cards && m.cards.length > 0) {
					const cardSummaries: string[] = [];
					for (const c of m.cards) {
						if (c.type === 'ingredients') {
							cardSummaries.push(`Zutaten-Checkliste: "${c.title}" (${c.items.length} Zutaten)`);
						} else if (c.type === 'recipe') {
							cardSummaries.push(`Rezept-Entwurf: "${c.recipe.title}"`);
						} else if (c.type === 'reschedule') {
							cardSummaries.push(`Essensplan-Verschiebung: ${c.summary}`);
						} else if (c.type === 'action') {
							cardSummaries.push(`Aktion: ${c.description}`);
						}
					}
					if (cardSummaries.length > 0) {
						text += `\n[Angehängte Karten: ${cardSummaries.join('; ')}]`;
					}
				}
				return {
					role: m.role as 'user' | 'assistant',
					text
				};
			});
	}

	async stopRecording() {
		if (this.status !== 'recording' || !this.#recorder) return;

		if (this.#durationTimer) {
			clearInterval(this.#durationTimer);
			this.#durationTimer = null;
		}

		this.status = 'processing';
		this.audioLevel = 0;

		const recentHistory = this.#getRecentHistory();

		const userMsgId = generateId();
		const userMsg: ChatMessage = {
			id: userMsgId,
			role: 'user',
			text: '🎤 Sprachnachricht...',
			timestamp: Date.now(),
			status: 'sending'
		};
		this.messages = [...this.messages, userMsg];
		this.#saveHistory();

		try {
			const blob = await this.#recorder.stop();
			this.#recorder = null;

			if (!blob || blob.size < 100) {
				this.messages = this.messages.filter((m) => m.id !== userMsgId);
				this.status = 'idle';
				this.#saveHistory();
				return;
			}

			const formData = new FormData();
			const mime = blob.type || 'audio/webm';
			formData.append('audio', blob, mime.includes('mp4') ? 'voice.mp4' : 'voice.webm');
			if (recentHistory.length > 0) {
				formData.append('history', JSON.stringify(recentHistory));
			}

			const res = await fetch('/api/assistant', {
				method: 'POST',
				body: formData
			});

			if (!res.ok) {
				const errData = await res.json().catch(() => null);
				throw new Error(errData?.error || `Fehler bei der Audioverarbeitung (${res.status})`);
			}

			const data: AssistantApiResponse = await res.json();
			const nextUserText = data.transcript?.trim() ? `🎤 „${data.transcript.trim()}“` : userMsg.text;
			this.messages = this.messages.map((m) =>
				m.id === userMsgId ? { ...m, status: 'done', text: nextUserText } : m
			);
			this.#handleApiResponse(data);
		} catch (err) {
			console.error('Assistant voice error:', err);
			this.messages = this.messages.map((m) =>
				m.id === userMsgId ? { ...m, status: 'error' } : m
			);
			this.status = 'error';
			this.errorMessage = (err as Error).message || 'Fehler beim Senden der Sprachnachricht.';
		} finally {
			if (this.status !== 'error') {
				this.status = 'idle';
			}
			this.#saveHistory();
		}
	}

	async toggleRecording() {
		if (this.status === 'recording') {
			await this.stopRecording();
		} else {
			await this.startRecording();
		}
	}

	async sendMessage(text: string) {
		const clean = text.trim();
		if (!clean) return;

		this.stopSpeaking();
		this.errorMessage = null;

		const recentHistory = this.#getRecentHistory();

		const userMsgId = generateId();
		const userMsg: ChatMessage = {
			id: userMsgId,
			role: 'user',
			text: clean,
			timestamp: Date.now(),
			status: 'sending'
		};

		this.messages = [...this.messages, userMsg];
		this.status = 'processing';
		this.#saveHistory();

		try {
			const res = await fetch('/api/assistant', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ message: clean, history: recentHistory })
			});

			if (!res.ok) {
				const errData = await res.json().catch(() => null);
				throw new Error(errData?.error || `Serverfehler (${res.status})`);
			}

			const data: AssistantApiResponse = await res.json();
			this.messages = this.messages.map((m) =>
				m.id === userMsgId ? { ...m, status: 'done' } : m
			);
			this.#handleApiResponse(data);
		} catch (err) {
			console.error('Assistant message error:', err);
			this.messages = this.messages.map((m) =>
				m.id === userMsgId ? { ...m, status: 'error' } : m
			);
			this.status = 'error';
			this.errorMessage = (err as Error).message || 'Nachricht konnte nicht verarbeitet werden.';
		} finally {
			if (this.status !== 'error') {
				this.status = 'idle';
			}
			this.#saveHistory();
		}
	}

	#handleApiResponse(data: AssistantApiResponse) {
		const replyText = data.reply || (data.error ? `Entschuldigung: ${data.error}` : 'Erledigt.');

		const cards: AssistantCard[] = data.cards ? [...data.cards] : [];

		// If actions were executed without specific card returned, create an action card
		if (data.actions && data.actions.length > 0 && cards.length === 0) {
			for (const action of data.actions) {
				cards.push({
					type: 'action',
					id: generateId(),
					actionType: action.type,
					description: action.description || 'Aktion ausgeführt',
					details: action.details,
					undoId: data.undoId ?? undefined,
					undone: false
				});
			}
		}

		const botMsg: ChatMessage = {
			id: generateId(),
			role: 'assistant',
			text: replyText,
			timestamp: Date.now(),
			status: 'done',
			cards: cards.length > 0 ? cards : undefined,
			undoId: data.undoId ?? undefined,
			undone: false
		};

		this.messages = [...this.messages, botMsg];
		this.#saveHistory();
		this.#dispatchSync();
	}

	async undo(undoId: string, messageId?: string, cardId?: string): Promise<boolean> {
		if (!undoId) return false;

		try {
			const res = await fetch('/api/assistant/undo', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ undoId })
			});

			if (!res.ok) {
				const errData = await res.json().catch(() => null);
				throw new Error(errData?.error || 'Rückgängigmachen fehlgeschlagen');
			}

			// Mark message/cards as undone
			this.messages = this.messages.map((m) => {
				let updated = m;
				if (m.id === messageId || m.undoId === undoId) {
					updated = { ...updated, undone: true };
				}
				if (updated.cards) {
					updated.cards = updated.cards.map((c) => {
						if (c.id === cardId || ('undoId' in c && c.undoId === undoId)) {
							return { ...c, undone: true };
						}
						return c;
					});
				}
				return updated;
			});

			this.#saveHistory();
			this.#dispatchSync();
			return true;
		} catch (err) {
			console.error('Undo error:', err);
			this.errorMessage = (err as Error).message || 'Konnte Aktion nicht rückgängig machen.';
			return false;
		}
	}

	async addSelectedIngredients(
		items: Array<{ name: string; amount?: string; unit?: string }>,
		cardId?: string
	): Promise<boolean> {
		if (!items.length) return false;

		const parsed = items.map((i) => {
			const qtyStr = [i.amount, i.unit].filter(Boolean).join(' ').trim();
			return { name: i.name, qty: qtyStr };
		});

		try {
			if (this.userId) {
				const store = getListStore(this.userId);
				store.add(parsed);
				await store.flush();
			} else {
				// Fallback direkt über /api/assistant
				await fetch('/api/assistant', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ action: 'shopping_add', items: parsed })
				});
			}

			// Mark card as submitted
			if (cardId) {
				this.messages = this.messages.map((m) => {
					if (!m.cards) return m;
					return {
						...m,
						cards: m.cards.map((c) => {
							if (c.id === cardId && c.type === 'ingredients') {
								return { ...c, submitted: true };
							}
							return c;
						})
					};
				});
				this.#saveHistory();
			}

			this.#dispatchSync();
			return true;
		} catch (err) {
			console.error('Add ingredients error:', err);
			this.errorMessage = 'Zutaten konnten nicht zur Einkaufsliste hinzugefügt werden.';
			return false;
		}
	}

	async saveRecipe(recipeDraft: RecipeDraft, cardId?: string): Promise<boolean> {
		try {
			const res = await fetch('/api/recipes', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					title: recipeDraft.title,
					description: recipeDraft.description || '',
					servings: recipeDraft.servings || 4,
					prepTimeMinutes: recipeDraft.prepTimeMinutes || null,
					ingredients: recipeDraft.ingredients.map((ing) => ({
						name: ing.name,
						qty: ing.amount || '',
						unit: ing.unit || '',
						category: ing.category || ''
					})),
					instructions: recipeDraft.instructions || [],
					tags: recipeDraft.tags || [],
					notes: recipeDraft.notes || ''
				})
			});

			if (!res.ok) {
				const err = await res.json().catch(() => null);
				throw new Error(err?.message || 'Rezept speichern fehlgeschlagen');
			}

			const data = await res.json();
			const savedId = data.recipe?.id;

			if (cardId) {
				this.messages = this.messages.map((m) => {
					if (!m.cards) return m;
					return {
						...m,
						cards: m.cards.map((c) => {
							if (c.id === cardId && c.type === 'recipe') {
								return {
									...c,
									saved: true,
									recipe: { ...c.recipe, id: savedId ?? c.recipe.id }
								};
							}
							return c;
						})
					};
				});
				this.#saveHistory();
			}

			this.#dispatchSync();
			return true;
		} catch (err) {
			console.error('Save recipe error:', err);
			this.errorMessage = (err as Error).message || 'Rezept konnte nicht gespeichert werden.';
			return false;
		}
	}

	async scheduleRecipe(recipeTitle: string, dateStr: string, cardId?: string): Promise<boolean> {
		if (!recipeTitle || !dateStr) return false;

		try {
			const res = await fetch('/api/mealplan', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					dateStr,
					title: recipeTitle,
					mealType: 'dinner'
				})
			});

			if (!res.ok) {
				throw new Error('Eintrag in den Essensplan fehlgeschlagen');
			}

			if (cardId) {
				this.messages = this.messages.map((m) => {
					if (!m.cards) return m;
					return {
						...m,
						cards: m.cards.map((c) => {
							if (c.id === cardId && c.type === 'recipe') {
								return { ...c, scheduledDate: dateStr };
							}
							return c;
						})
					};
				});
				this.#saveHistory();
			}

			this.#dispatchSync();
			return true;
		} catch (err) {
			console.error('Schedule recipe error:', err);
			this.errorMessage = (err as Error).message || 'Konnte nicht in den Essensplan eingetragen werden.';
			return false;
		}
	}

	speak(text: string, messageId?: string) {
		if (this.speakingMessageId === messageId) {
			this.stopSpeaking();
			return;
		}
		this.stopSpeaking();
		this.speakingMessageId = messageId ?? null;
		this.#cancelTts = speakText(text, () => {
			if (this.speakingMessageId === messageId) {
				this.speakingMessageId = null;
			}
			this.#cancelTts = null;
		});
	}

	stopSpeaking() {
		if (this.#cancelTts) {
			this.#cancelTts();
			this.#cancelTts = null;
		}
		stopSpeaking();
		this.speakingMessageId = null;
	}

	#dispatchSync() {
		if (typeof window !== 'undefined') {
			window.dispatchEvent(new CustomEvent('haushaltsplaner:sync'));
		}
	}
}

export const assistant = new AssistantStore();
