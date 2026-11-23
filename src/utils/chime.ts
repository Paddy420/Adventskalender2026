interface ActiveSfx {
  audio: HTMLAudioElement;
  fadeTimer: number | null;
  stopTimer: number | null;
}

let activeSfx: ActiveSfx | null = null;
let preloadedOpen: HTMLAudioElement | null = null;
let preloadedLocked: HTMLAudioElement | null = null;

function ensurePreloaded(): void {
  if (typeof window === 'undefined') return;
  if (!preloadedOpen) {
    preloadedOpen = new Audio('/sounds/door-open.mp3');
    preloadedOpen.preload = 'auto';
  }
  if (!preloadedLocked) {
    preloadedLocked = new Audio('/sounds/door-locked.mp3');
    preloadedLocked.preload = 'auto';
  }
}

export function stopDoorSfx(): void {
  if (!activeSfx) return;
  if (activeSfx.fadeTimer !== null) window.clearInterval(activeSfx.fadeTimer);
  if (activeSfx.stopTimer !== null) window.clearTimeout(activeSfx.stopTimer);
  activeSfx.audio.pause();
  activeSfx.audio.currentTime = 0;
  activeSfx = null;
}

function playClip(src: string, volume: number, maxDurationMs: number, fadeOutMs: number): void {
  if (typeof window === 'undefined') return;
  ensurePreloaded();
  stopDoorSfx();

  const audio = new Audio(src);
  audio.volume = volume;
  audio.currentTime = 0;

  const entry: ActiveSfx = {
    audio,
    fadeTimer: null,
    stopTimer: null,
  };
  activeSfx = entry;

  void audio.play().catch(() => {
    // Ignore autoplay restrictions
  });

  const fadeStartMs = Math.max(100, maxDurationMs - fadeOutMs);
  entry.stopTimer = window.setTimeout(() => {
    const steps = 10;
    const stepMs = Math.max(15, Math.floor(fadeOutMs / steps));
    let step = 0;
    entry.fadeTimer = window.setInterval(() => {
      step += 1;
      const remaining = Math.max(0, 1 - step / steps);
      audio.volume = volume * remaining;
      if (step >= steps) {
        if (activeSfx === entry) {
          stopDoorSfx();
        } else {
          if (entry.fadeTimer !== null) window.clearInterval(entry.fadeTimer);
          audio.pause();
        }
      }
    }, stepMs);
  }, fadeStartMs);
}

/**
 * Plays a real recorded old wooden door creaking slowly open.
 */
export function playDoorCreak(): void {
  playClip('/sounds/door-open.mp3', 0.72, 2600, 450);
}

/**
 * Plays a real recorded locked heavy wooden door rattling.
 */
export function playLockedRattle(): void {
  playClip('/sounds/door-locked.mp3', 0.75, 1650, 320);
}
