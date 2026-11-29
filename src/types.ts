export interface DoorData {
  day: number;
  unlocked: boolean;
  isToday: boolean;
  hasAudio: boolean;
  title: string | null;
  note: string | null;
  daysUntilUnlock: number;
}

export interface CalendarResponse {
  title: string;
  subtitle: string;
  year: number;
  timezone: string;
  serverNowIso: string;
  adventStartIso: string;
  isBeforeAdvent: boolean;
  isAfterAdvent: boolean;
  todayDay: number | null;
  maxUnlockedDay: number;
  previewMode: boolean;
  simulatedDate: string | null;
  hasIntroAudio?: boolean;
  doors: DoorData[];
}

export interface AuthStatusResponse {
  authenticated: boolean;
  requiresCode: boolean;
  previewMode: boolean;
  simulatedDate: string | null;
  title: string;
}
