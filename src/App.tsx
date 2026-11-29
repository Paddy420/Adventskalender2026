import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, Loader2, Play, Pause } from 'lucide-react';
import type { AuthStatusResponse, CalendarResponse, DoorData } from './types';
import { fetchAuthStatus, fetchCalendar, getIntroAudioUrl } from './utils/api';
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

export function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [calendar, setCalendar] = useState<CalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [progress, setProgress] = useState<ProgressState>(() => loadProgress());
  const [openingDoorDay, setOpeningDoorDay] = useState<number | null>(null);
  const [activeDoorDay, setActiveDoorDay] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [introPlaying, setIntroPlaying] = useState(false);
  const [introProgress, setIntroProgress] = useState(0);
  const introAudioRef = useRef<HTMLAudioElement | null>(null);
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
      document.title = auth.title || 'Svenja Noll und die verlorenen Jahre';
      if (auth.authenticated) {
        const cal = await fetchCalendar();
        setCalendar(cal);
        document.title = cal.title || 'Svenja Noll und die verlorenen Jahre';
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
    if (!calendar) return [];
    return [...calendar.doors].sort((a, b) => a.day - b.day);
  }, [calendar]);

  const activeDoor = activeDoorDay ? doorsByDay.get(activeDoorDay) ?? null : null;

  const handleLockedTap = useCallback(
    (door: DoorData) => {
      if (progress.soundEnabled) {
        playLockedRattle();
      }
      const daysLabel = door.daysUntilUnlock === 1 ? 'noch 1 Tag' : `noch ${door.daysUntilUnlock} Tage`;
      showToast(`Kapitel ${door.day} wartet noch hinter verschlossener Tür – am ${door.day}. Dezember geht es weiter (${daysLabel}).`);
    },
    [progress.soundEnabled, showToast],
  );

  const handleOpenDoor = useCallback(
    (door: DoorData) => {
      if (!door.unlocked) return;
      if (introAudioRef.current && !introAudioRef.current.paused) {
        introAudioRef.current.pause();
      }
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

  const handleToggleIntro = useCallback(() => {
    const audio = introAudioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => {
        setIntroPlaying(false);
      });
    } else {
      audio.pause();
    }
  }, []);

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
          <p className="text-sm">Bernsteinlicht wird entfacht…</p>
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
          <header className="relative mb-7 pt-2 text-center sm:mb-9">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={progress.soundEnabled ? 'Öffnungs-Klang stummschalten' : 'Öffnungs-Klang einschalten'}
              title={progress.soundEnabled ? 'Klang an' : 'Klang aus'}
              className="absolute top-1 right-0 inline-flex h-8 w-8 items-center justify-center rounded-full border border-amber-200/20 bg-[#0d1b34]/80 text-amber-200/80 transition hover:border-amber-300/45 hover:text-amber-100"
            >
              {progress.soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>

            <h1 className="font-serif-display px-10 text-3xl font-bold tracking-tight text-amber-100 drop-shadow-[0_2px_18px_rgba(251,191,36,0.25)] sm:px-0 sm:text-5xl">
              {calendar.title}
            </h1>

            {calendar.subtitle && (
              <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-amber-100/75 sm:text-base">
                {calendar.subtitle}
              </p>
            )}

            {calendar.hasIntroAudio && (
              <div className="mt-3 flex flex-col items-center">
                <audio
                  ref={introAudioRef}
                  src={getIntroAudioUrl()}
                  preload="metadata"
                  onPlay={() => setIntroPlaying(true)}
                  onPause={() => setIntroPlaying(false)}
                  onEnded={() => {
                    setIntroPlaying(false);
                    setIntroProgress(0);
                  }}
                  onTimeUpdate={(e) => {
                    const { currentTime, duration } = e.currentTarget;
                    if (duration > 0) {
                      setIntroProgress(Math.min(100, (currentTime / duration) * 100));
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleToggleIntro}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-amber-200/85 transition hover:text-amber-100"
                >
                  {introPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5 fill-current text-amber-300" />
                      <span>Hörbuch-Intro pausieren</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current text-amber-300" />
                      <span>Hörbuch-Intro anhören</span>
                    </>
                  )}
                </button>
                {(introPlaying || introProgress > 0) && (
                  <div className="mt-1.5 h-0.5 w-36 overflow-hidden rounded-full bg-amber-100/15">
                    <div
                      className="h-full rounded-full bg-amber-300 transition-[width] duration-150"
                      style={{ width: `${introProgress}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {!calendar.isBeforeAdvent && (
              <p className="mt-3 text-xs text-amber-100/60">
                {calendar.todayDay ? (
                  <strong className="font-medium text-amber-200/90">{calendar.todayDay}. Dezember</strong>
                ) : (
                  'Alle 24 Kapitel sind offen'
                )}
              </p>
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
            Für Svenja – voller Erinnerungen, Abenteuer und ganz viel Liebe ✨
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
