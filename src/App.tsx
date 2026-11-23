import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, Sparkles, Loader2 } from 'lucide-react';
import type { AuthStatusResponse, CalendarResponse, DoorData } from './types';
import { fetchAuthStatus, fetchCalendar } from './utils/api';
import { loadProgress, saveProgress, type ProgressState } from './utils/storage';
import { playDoorCreak, playLockedRattle } from './utils/chime';
import { Snowfall } from './components/Snowfall';
import { WinterBackdrop } from './components/WinterBackdrop';
import { FairyLights } from './components/FairyLights';
import { LoginGate } from './components/LoginGate';
import { CountdownBanner } from './components/CountdownBanner';
import { PreviewBanner } from './components/PreviewBanner';
import { AdventDoor } from './components/AdventDoor';
import { AudioPlayerModal } from './components/AudioPlayerModal';

// Classic shuffled order of 1..24 like a real Advent calendar
const SHUFFLED_DAYS = [
  14, 3, 21, 7, 19, 1,
  11, 24, 6, 16, 2, 22,
  9, 13, 5, 18, 23, 8,
  12, 4, 20, 15, 10, 17,
];

export function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [calendar, setCalendar] = useState<CalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [progress, setProgress] = useState<ProgressState>(() => loadProgress());
  const [openingDoorDay, setOpeningDoorDay] = useState<number | null>(null);
  const [activeDoorDay, setActiveDoorDay] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const openTimerRef = useRef<number | null>(null);

  const updateProgress = useCallback((updater: (prev: ProgressState) => ProgressState) => {
    setProgress((prev) => {
      const next = updater(prev);
      saveProgress(next);
      return next;
    });
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const auth = await fetchAuthStatus();
      setAuthStatus(auth);
      document.title = auth.title || 'Unser Adventskalender';
      if (auth.authenticated) {
        const cal = await fetchCalendar();
        setCalendar(cal);
        document.title = cal.title || 'Unser Adventskalender';
      } else {
        setCalendar(null);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : null));
        setCalendar(null);
      } else {
        setError('Der Adventskalender konnte gerade nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (openTimerRef.current) window.clearTimeout(openTimerRef.current);
    };
  }, [loadAll]);

  const doorsByDay = useMemo(() => {
    const map = new Map<number, DoorData>();
    if (calendar) {
      for (const d of calendar.doors) {
        map.set(d.day, d);
      }
    }
    return map;
  }, [calendar]);

  const orderedDoors = useMemo(() => {
    return SHUFFLED_DAYS.map((day) => doorsByDay.get(day)).filter(
      (d): d is DoorData => Boolean(d),
    );
  }, [doorsByDay]);

  const activeDoor = activeDoorDay ? doorsByDay.get(activeDoorDay) ?? null : null;

  const handleLockedTap = useCallback(
    (door: DoorData) => {
      if (progress.soundEnabled) {
        playLockedRattle();
      }
      const daysLabel = door.daysUntilUnlock === 1 ? 'noch 1 Tag' : `noch ${door.daysUntilUnlock} Tage`;
      showToast(`Türchen ${door.day} öffnet sich am ${door.day}. Dezember – ${daysLabel} Geduld ✨`);
    },
    [progress.soundEnabled, showToast],
  );

  const handleOpenDoor = useCallback(
    (door: DoorData) => {
      if (!door.unlocked) return;
      if (progress.soundEnabled) {
        playDoorCreak();
      }

      setOpeningDoorDay(door.day);
      updateProgress((prev) => ({
        ...prev,
        openedDoors: prev.openedDoors.includes(door.day)
          ? prev.openedDoors
          : [...prev.openedDoors, door.day],
      }));

      if (openTimerRef.current) {
        window.clearTimeout(openTimerRef.current);
      }
      openTimerRef.current = window.setTimeout(() => {
        setActiveDoorDay(door.day);
        setOpeningDoorDay(null);
      }, 780);
    },
    [progress.soundEnabled, updateProgress],
  );

  const handleSavePosition = useCallback(
    (day: number, seconds: number) => {
      updateProgress((prev) => ({
        ...prev,
        positions: { ...prev.positions, [day]: seconds },
      }));
    },
    [updateProgress],
  );

  const handleMarkCompleted = useCallback(
    (day: number) => {
      updateProgress((prev) => ({
        ...prev,
        completedDoors: prev.completedDoors.includes(day)
          ? prev.completedDoors
          : [...prev.completedDoors, day],
      }));
    },
    [updateProgress],
  );

  const handleChangePlaybackRate = useCallback(
    (rate: number) => {
      updateProgress((prev) => ({ ...prev, playbackRate: rate }));
    },
    [updateProgress],
  );

  const handleToggleAutoPlayNext = useCallback(
    (enabled: boolean) => {
      updateProgress((prev) => ({ ...prev, autoPlayNext: enabled }));
    },
    [updateProgress],
  );

  const handleToggleSound = useCallback(() => {
    updateProgress((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  }, [updateProgress]);

  const handlePreviewDateChange = useCallback(
    (newDate: string | null) => {
      const url = new URL(window.location.href);
      if (newDate) {
        url.searchParams.set('date', newDate);
      } else {
        url.searchParams.delete('date');
      }
      window.history.replaceState({}, '', url.toString());
      setActiveDoorDay(null);
      void loadAll();
    },
    [loadAll],
  );

  const handlePlayNext = useCallback(() => {
    if (!activeDoorDay || !calendar) return;
    const nextDay = activeDoorDay + 1;
    const nextDoor = doorsByDay.get(nextDay);
    if (nextDoor?.unlocked) {
      updateProgress((prev) => ({
        ...prev,
        openedDoors: prev.openedDoors.includes(nextDay)
          ? prev.openedDoors
          : [...prev.openedDoors, nextDay],
      }));
      setActiveDoorDay(nextDay);
    }
  }, [activeDoorDay, calendar, doorsByDay, updateProgress]);

  const handlePlayPrev = useCallback(() => {
    if (!activeDoorDay) return;
    const prevDay = activeDoorDay - 1;
    const prevDoor = doorsByDay.get(prevDay);
    if (prevDoor?.unlocked) {
      setActiveDoorDay(prevDay);
    }
  }, [activeDoorDay, doorsByDay]);

  const unlockedOpenedCount = useMemo(() => {
    if (!calendar) return 0;
    return progress.openedDoors.filter((d) => d <= calendar.maxUnlockedDay).length;
  }, [calendar, progress.openedDoors]);

  return (
    <div className="relative min-h-dvh pb-20">
      <WinterBackdrop />
      <Snowfall />

      {calendar?.previewMode && (
        <PreviewBanner
          year={calendar.year}
          simulatedDate={calendar.simulatedDate}
          onSelectDate={handlePreviewDateChange}
        />
      )}

      <FairyLights />

      {loading ? (
        <div className="relative z-10 flex min-h-[70dvh] flex-col items-center justify-center gap-3 text-amber-100/75">
          <Loader2 className="h-7 w-7 animate-spin text-amber-300" />
          <p className="text-sm">Lichter werden angezündet…</p>
        </div>
      ) : error ? (
        <div className="relative z-10 mx-auto mt-20 max-w-md px-4 text-center">
          <p className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5 text-sm text-rose-100">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="mt-4 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#1a1104]"
          >
            Erneut versuchen
          </button>
        </div>
      ) : authStatus && !authStatus.authenticated ? (
        <LoginGate title={authStatus.title} onAuthenticated={() => void loadAll()} />
      ) : calendar ? (
        <main className="relative z-10 mx-auto max-w-5xl px-4 pt-2 sm:px-6">
          {/* Header */}
          <header className="mb-7 text-center sm:mb-9">
            <div className="mb-3 flex items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-200">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                Advent {calendar.year}
              </span>
              <button
                type="button"
                onClick={handleToggleSound}
                aria-label={progress.soundEnabled ? 'Öffnungs-Klang stummschalten' : 'Öffnungs-Klang einschalten'}
                title={progress.soundEnabled ? 'Klang an' : 'Klang aus'}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-amber-200/20 bg-[#0d1b34]/80 text-amber-200/80 transition hover:border-amber-300/45 hover:text-amber-100"
              >
                {progress.soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              </button>
            </div>

            <h1 className="font-serif-display text-3xl font-bold tracking-tight text-amber-100 drop-shadow-[0_2px_18px_rgba(251,191,36,0.25)] sm:text-5xl">
              {calendar.title}
            </h1>

            {calendar.subtitle && (
              <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-amber-100/75 sm:text-base">
                {calendar.subtitle}
              </p>
            )}

            {!calendar.isBeforeAdvent && (
              <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-2 text-xs text-amber-100/65">
                {calendar.todayDay ? (
                  <span className="rounded-full border border-amber-300/20 bg-[#0d1b34]/75 px-3 py-1">
                    Heute ist der <strong className="text-amber-200">{calendar.todayDay}. Dezember</strong>
                  </span>
                ) : (
                  <span className="rounded-full border border-amber-300/20 bg-[#0d1b34]/75 px-3 py-1">
                    Frohe Weihnachten ✨ Alle 24 Türchen sind geöffnet
                  </span>
                )}
                <span className="rounded-full border border-amber-200/15 bg-[#0d1b34]/60 px-3 py-1">
                  {unlockedOpenedCount} / {calendar.maxUnlockedDay} geöffnet
                </span>
              </div>
            )}
          </header>

          {/* Pre-December Countdown */}
          {calendar.isBeforeAdvent && (
            <CountdownBanner
              adventStartIso={calendar.adventStartIso}
              serverNowIso={calendar.serverNowIso}
              onReachedZero={() => void loadAll()}
            />
          )}

          {/* 24 Advent Doors Grid */}
          <section aria-label="24 Adventskalender-Türchen">
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-4 md:grid-cols-6 md:gap-4">
              {orderedDoors.map((door) => (
                <AdventDoor
                  key={door.day}
                  door={door}
                  isOpened={progress.openedDoors.includes(door.day)}
                  isCompleted={progress.completedDoors.includes(door.day)}
                  isOpening={openingDoorDay === door.day}
                  onLockedTap={handleLockedTap}
                  onOpenDoor={handleOpenDoor}
                />
              ))}
            </div>
          </section>

          <footer className="mt-10 text-center text-xs text-amber-100/40">
            Mit Liebe gemacht für eine gemütliche Adventszeit ✨
          </footer>
        </main>
      ) : null}

      {/* Friendly Toast for Locked Doors */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-5 left-4 z-40 mx-auto max-w-md rounded-2xl border border-amber-300/35 bg-[#101e38]/95 px-4 py-3 text-center text-sm text-amber-100 shadow-[0_14px_45px_rgba(0,0,0,0.65)] backdrop-blur-md"
        >
          {toast}
        </div>
      )}

      {/* Chapter Audio Player Modal */}
      {activeDoor && calendar && (
        <AudioPlayerModal
          door={activeDoor}
          calendarTitle={calendar.title}
          initialPosition={progress.positions[activeDoor.day] ?? 0}
          playbackRate={progress.playbackRate}
          autoPlayNext={progress.autoPlayNext}
          hasNextUnlocked={activeDoor.day < calendar.maxUnlockedDay}
          onClose={() => setActiveDoorDay(null)}
          onSavePosition={handleSavePosition}
          onMarkCompleted={handleMarkCompleted}
          onChangePlaybackRate={handleChangePlaybackRate}
          onToggleAutoPlayNext={handleToggleAutoPlayNext}
          onPlayNext={handlePlayNext}
          onPlayPrev={activeDoor.day > 1 ? handlePlayPrev : undefined}
        />
      )}
    </div>
  );
}

export default App;
