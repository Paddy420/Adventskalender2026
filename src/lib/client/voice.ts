/** Aufnahme per MediaRecorder (für Gemini) bzw. Browser-Diktat als Fallback. */

export function recorderSupported() {
	return typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
}

type SpeechRecognitionResultItem = { transcript: string; confidence?: number };
type SpeechRecognitionResult = ArrayLike<SpeechRecognitionResultItem> & { isFinal?: boolean };

type SpeechRecognitionCtor = new () => {
	lang: string;
	interimResults: boolean;
	continuous: boolean;
	start(): void;
	stop(): void;
	onresult: ((e: { results: ArrayLike<SpeechRecognitionResult> }) => void) | null;
	onerror: ((e: { error: string }) => void) | null;
	onend: (() => void) | null;
};

function speechCtor(): SpeechRecognitionCtor | null {
	if (typeof window === 'undefined') return null;
	const w = window as unknown as Record<string, SpeechRecognitionCtor | undefined>;
	return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const dictationSupported = () => !!speechCtor();

export class Recorder {
	#rec: MediaRecorder | null = null;
	#chunks: Blob[] = [];
	#stream: MediaStream | null = null;
	#timer: ReturnType<typeof setTimeout> | null = null;

	async start(maxMs = 60_000, onAutoStop?: () => void) {
		this.#stream = await navigator.mediaDevices.getUserMedia({ audio: true });
		const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((t) =>
			MediaRecorder.isTypeSupported?.(t)
		);
		this.#rec = new MediaRecorder(this.#stream, mime ? { mimeType: mime } : undefined);
		this.#chunks = [];
		this.#rec.ondataavailable = (e) => e.data.size && this.#chunks.push(e.data);
		this.#rec.start();
		this.#timer = setTimeout(() => onAutoStop?.(), maxMs);
	}

	stop(): Promise<Blob> {
		return new Promise((resolve) => {
			if (this.#timer) clearTimeout(this.#timer);
			const rec = this.#rec;
			if (!rec) return resolve(new Blob());
			rec.onstop = () => {
				this.#stream?.getTracks().forEach((t) => t.stop());
				resolve(new Blob(this.#chunks, { type: rec.mimeType || 'audio/webm' }));
			};
			rec.stop();
		});
	}

	cancel() {
		if (this.#timer) clearTimeout(this.#timer);
		try {
			this.#rec?.stop();
		} catch {
			/* ignore */
		}
		this.#stream?.getTracks().forEach((t) => t.stop());
	}
}

export function dictate(onText: (t: string) => void, onEnd: (err?: string) => void) {
	const Ctor = speechCtor();
	if (!Ctor) return onEnd('nicht unterstützt');
	const r = new Ctor();
	r.lang = 'de-DE';
	r.interimResults = false;
	r.continuous = false;
	r.onresult = (e) => {
		const t = Array.from(e.results)
			.map((res) => res[0]?.transcript ?? '')
			.join(' ')
			.trim();
		if (t) onText(t);
	};
	r.onerror = (e) => onEnd(e.error);
	r.onend = () => onEnd();
	r.start();
	return () => r.stop();
}

export function dictateContinuous(
	onResult: (finalText: string, interimText: string) => void,
	onEnd: (err?: string) => void
) {
	const Ctor = speechCtor();
	if (!Ctor) {
		onEnd('nicht unterstützt');
		return () => {};
	}
	const r = new Ctor();
	r.lang = 'de-DE';
	r.interimResults = true;
	r.continuous = true;

	r.onresult = (e) => {
		let final = '';
		let interim = '';
		for (let i = 0; i < e.results.length; i++) {
			const res = e.results[i];
			const transcript = res[0]?.transcript ?? '';
			if (res.isFinal) {
				final += (final ? ' ' : '') + transcript;
			} else {
				interim += (interim ? ' ' : '') + transcript;
			}
		}
		onResult(final.trim(), interim.trim());
	};

	r.onerror = (e) => onEnd(e.error);
	r.onend = () => onEnd();
	try {
		r.start();
	} catch (e) {
		onEnd((e as Error).message);
	}
	return () => {
		try {
			r.stop();
		} catch {
			/* ignore */
		}
	};
}
