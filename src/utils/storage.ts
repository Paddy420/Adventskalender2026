const STORAGE_KEY = 'advent_calendar_progress_v1';

export interface ProgressState {
  openedDoors: number[];
  completedDoors: number[];
  positions: Record<number, number>;
  playbackRate: number;
  autoPlayNext: boolean;
  soundEnabled: boolean;
}

const DEFAULT_STATE: ProgressState = {
  openedDoors: [],
  completedDoors: [],
  positions: {},
  playbackRate: 1,
  autoPlayNext: false,
  soundEnabled: true,
};

export function loadProgress(): ProgressState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<ProgressState>;
    return {
      openedDoors: Array.isArray(parsed.openedDoors) ? parsed.openedDoors.filter((n) => typeof n === 'number') : [],
      completedDoors: Array.isArray(parsed.completedDoors)
        ? parsed.completedDoors.filter((n) => typeof n === 'number')
        : [],
      positions: parsed.positions && typeof parsed.positions === 'object' ? parsed.positions : {},
      playbackRate:
        typeof parsed.playbackRate === 'number' && parsed.playbackRate >= 0.75 && parsed.playbackRate <= 1.5
          ? parsed.playbackRate
          : 1,
      autoPlayNext: typeof parsed.autoPlayNext === 'boolean' ? parsed.autoPlayNext : false,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveProgress(state: ProgressState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
