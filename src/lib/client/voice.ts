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

export interface RecorderOptions {
	maxMs?: number;
	onAutoStop?: () => void;
	onVolume?: (level: number) => void;
	silenceTimeoutMs?: number;
}

export class Recorder {
	#rec: MediaRecorder | null = null;
	#chunks: Blob[] = [];
	#stream: MediaStream | null = null;
	#timer: ReturnType<typeof setTimeout> | null = null;
	#audioCtx: AudioContext | null = null;
	#analyser: AnalyserNode | null = null;
	#animFrame: number | null = null;
	#silenceTimer: ReturnType<typeof setTimeout> | null = null;
	#hasSpoken = false;

	async start(optsOrMaxMs?: number | RecorderOptions, legacyAutoStop?: () => void) {
		let maxMs = 60_000;
		let onAutoStop: (() => void) | undefined = legacyAutoStop;
		let onVolume: ((level: number) => void) | undefined;
		let silenceTimeoutMs = 2200;

		if (typeof optsOrMaxMs === 'number') {
			maxMs = optsOrMaxMs;
		} else if (optsOrMaxMs && typeof optsOrMaxMs === 'object') {
			maxMs = optsOrMaxMs.maxMs ?? 60_000;
			onAutoStop = optsOrMaxMs.onAutoStop;
			onVolume = optsOrMaxMs.onVolume;
			silenceTimeoutMs = optsOrMaxMs.silenceTimeoutMs ?? 2200;
		}

		this.#stream = await navigator.mediaDevices.getUserMedia({ audio: true });
		const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((t) =>
			MediaRecorder.isTypeSupported?.(t)
		);
		this.#rec = new MediaRecorder(this.#stream, mime ? { mimeType: mime } : undefined);
		this.#chunks = [];
		this.#rec.ondataavailable = (e) => e.data.size && this.#chunks.push(e.data);
		this.#rec.start(250);

		// Audio level & silence analysis
		try {
			const AudioContextClass =
				window.AudioContext ||
				(window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
			if (AudioContextClass) {
				this.#audioCtx = new AudioContextClass();
				const source = this.#audioCtx.createMediaStreamSource(this.#stream);
				this.#analyser = this.#audioCtx.createAnalyser();
				this.#analyser.fftSize = 256;
				source.connect(this.#analyser);

				const dataArray = new Uint8Array(this.#analyser.frequencyBinCount);
				const checkAudio = () => {
					if (!this.#analyser) return;
					this.#analyser.getByteFrequencyData(dataArray);
					let sum = 0;
					for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
					const avg = sum / dataArray.length;
					const normalized = Math.min(1, avg / 128);
					onVolume?.(normalized);

					// Voice threshold check
					if (avg > 14) {
						this.#hasSpoken = true;
						if (this.#silenceTimer) {
							clearTimeout(this.#silenceTimer);
							this.#silenceTimer = null;
						}
					} else if (this.#hasSpoken && !this.#silenceTimer) {
						this.#silenceTimer = setTimeout(() => {
							onAutoStop?.();
						}, silenceTimeoutMs);
					}

					this.#animFrame = requestAnimationFrame(checkAudio);
				};
				checkAudio();
			}
		} catch (e) {
			console.warn('Audio analyser unavailable:', e);
		}

		this.#timer = setTimeout(() => onAutoStop?.(), maxMs);
	}

	#cleanupAudioAnalysis() {
		if (this.#silenceTimer) clearTimeout(this.#silenceTimer);
		if (this.#animFrame) cancelAnimationFrame(this.#animFrame);
		if (this.#audioCtx && this.#audioCtx.state !== 'closed') {
			try {
				this.#audioCtx.close();
			} catch {
				/* ignore */
			}
		}
		this.#audioCtx = null;
		this.#analyser = null;
	}

	stop(): Promise<Blob> {
		this.#cleanupAudioAnalysis();
		return new Promise((resolve) => {
			if (this.#timer) clearTimeout(this.#timer);
			const rec = this.#rec;
			if (!rec) return resolve(new Blob());
			rec.onstop = () => {
				this.#stream?.getTracks().forEach((t) => t.stop());
				resolve(new Blob(this.#chunks, { type: rec.mimeType || 'audio/webm' }));
			};
			try {
				rec.stop();
			} catch {
				resolve(new Blob(this.#chunks, { type: rec.mimeType || 'audio/webm' }));
			}
		});
	}

	cancel() {
		this.#cleanupAudioAnalysis();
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

/** Text-to-Speech (TTS) Browser Helper */
export function ttsSupported(): boolean {
	return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function speakText(text: string, onEnd?: () => void): () => void {
	if (!ttsSupported()) {
		onEnd?.();
		return () => {};
	}
	try {
		window.speechSynthesis.cancel();
		const clean = text
			.replace(/[*_#`[\]()]/g, '')
			.replace(/https?:\/\/\S+/g, '')
			.trim();
		if (!clean) {
			onEnd?.();
			return () => {};
		}
		const utterance = new SpeechSynthesisUtterance(clean);
		utterance.lang = 'de-DE';
		utterance.rate = 1.05;
		utterance.pitch = 1.0;
		utterance.onend = () => onEnd?.();
		utterance.onerror = () => onEnd?.();
		window.speechSynthesis.speak(utterance);
		return () => {
			try {
				window.speechSynthesis.cancel();
			} catch {
				/* ignore */
			}
		};
	} catch (e) {
		console.warn('TTS error:', e);
		onEnd?.();
		return () => {};
	}
}

export function stopSpeaking(): void {
	if (ttsSupported()) {
		try {
			window.speechSynthesis.cancel();
		} catch {
			/* ignore */
		}
	}
}
