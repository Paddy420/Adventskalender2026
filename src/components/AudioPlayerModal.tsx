import { useEffect, useRef, useState } from 'react';
import {
  X,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  SkipForward,
  Volume2,
  Loader2,
  Music2,
  Check,
} from 'lucide-react';
import type { DoorData } from '../types';
import { getAudioStreamUrl } from '../utils/api';

interface AudioPlayerModalProps {
  door: DoorData;
  calendarTitle: string;
  initialPosition: number;
  playbackRate: number;
  autoPlayNext: boolean;
  hasNextUnlocked: boolean;
  onClose: () => void;
  onSavePosition: (day: number, seconds: number) => void;
  onMarkCompleted: (day: number) => void;
  onChangePlaybackRate: (rate: number) => void;
  onToggleAutoPlayNext: (enabled: boolean) => void;
  onPlayNext: () => void;
  onPlayPrev?: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5];
const AUTOPLAY_NEXT_DELAY_MS = 5000;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function AudioPlayerModal({
  door,
  calendarTitle,
  initialPosition,
  playbackRate,
  autoPlayNext,
  hasNextUnlocked,
  onClose,
  onSavePosition,
  onMarkCompleted,
  onChangePlaybackRate,
  onToggleAutoPlayNext,
  onPlayNext,
  onPlayPrev,
}: AudioPlayerModalProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const restoredForDayRef = useRef<number | null>(null);
  const initialPositionRef = useRef(initialPosition);
  const shouldAutoPlayRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(door.hasAudio);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(initialPosition);
  const [duration, setDuration] = useState(0);
  const [autoPlayTargetAt, setAutoPlayTargetAt] = useState<number | null>(null);
  const [autoPlayCountdown, setAutoPlayCountdown] = useState<number | null>(null);

  const cancelAutoPlayCountdown = () => {
    setAutoPlayTargetAt(null);
    setAutoPlayCountdown(null);
  };

  const audioSrc = door.hasAudio ? getAudioStreamUrl(door.day) : '';

  // Close on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Reset state when switching chapter (do NOT depend on initialPosition, which updates while playing)
  useEffect(() => {
    restoredForDayRef.current = null;
    initialPositionRef.current = initialPosition;
    if (!door.hasAudio) {
      shouldAutoPlayRef.current = false;
    }
    setIsPlaying(false);
    setAudioError(null);
    setIsLoading(door.hasAudio);
    setCurrentTime(initialPosition);
    setDuration(0);
    setAutoPlayTargetAt(null);
    setAutoPlayCountdown(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [door.day, door.hasAudio]);

  // Delay auto-advancing to the next chapter so endings have room to breathe
  useEffect(() => {
    if (autoPlayTargetAt === null) return;
    if (!autoPlayNext || !hasNextUnlocked) {
      setAutoPlayTargetAt(null);
      setAutoPlayCountdown(null);
      return;
    }

    const updateRemaining = () => {
      const remainingMs = autoPlayTargetAt - Date.now();
      setAutoPlayCountdown(Math.max(1, Math.ceil(remainingMs / 1000)));
    };

    updateRemaining();
    const remainingMs = Math.max(0, autoPlayTargetAt - Date.now());
    const intervalId = window.setInterval(updateRemaining, 250);
    const timeoutId = window.setTimeout(() => {
      setAutoPlayTargetAt(null);
      setAutoPlayCountdown(null);
      shouldAutoPlayRef.current = true;
      onPlayNext();
    }, remainingMs);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(timeoutId);
    };
  }, [autoPlayTargetAt, autoPlayNext, hasNextUnlocked, onPlayNext]);

  // Keep playbackRate synced
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, door.day]);

  // Save playback position on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current && Number.isFinite(audioRef.current.currentTime)) {
        onSavePosition(door.day, audioRef.current.currentTime);
      }
    };
  }, [door.day, onSavePosition]);

  // MediaSession API for iOS/Android lockscreen controls
  useEffect(() => {
    if (!('mediaSession' in navigator) || !door.hasAudio) return;

    navigator.mediaSession.metadata = new MediaMetadata({
      title: door.title || `Kapitel ${door.day}`,
      artist: calendarTitle,
      album: `Türchen ${door.day} • ${door.day}. Dezember`,
      artwork: [
        { src: '/icons/icon.svg', sizes: '512x512', type: 'image/svg+xml' },
      ],
    });

    const audio = audioRef.current;
    navigator.mediaSession.setActionHandler('play', () => {
      void audio?.play();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      audio?.pause();
    });
    navigator.mediaSession.setActionHandler('seekbackward', (details) => {
      if (!audio) return;
      audio.currentTime = Math.max(0, audio.currentTime - (details.seekOffset || 15));
    });
    navigator.mediaSession.setActionHandler('seekforward', (details) => {
      if (!audio) return;
      const max = Number.isFinite(audio.duration) ? audio.duration : audio.currentTime + 15;
      audio.currentTime = Math.min(max, audio.currentTime + (details.seekOffset || 15));
    });
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (!audio || typeof details.seekTime !== 'number') return;
      audio.currentTime = details.seekTime;
    });
    navigator.mediaSession.setActionHandler(
      'nexttrack',
      hasNextUnlocked
        ? () => {
            shouldAutoPlayRef.current = true;
            onPlayNext();
          }
        : null,
    );
    navigator.mediaSession.setActionHandler(
      'previoustrack',
      onPlayPrev
        ? () => {
            shouldAutoPlayRef.current = true;
            onPlayPrev();
          }
        : null,
    );

    return () => {
      navigator.mediaSession.setActionHandler('play', null);
      navigator.mediaSession.setActionHandler('pause', null);
      navigator.mediaSession.setActionHandler('seekbackward', null);
      navigator.mediaSession.setActionHandler('seekforward', null);
      navigator.mediaSession.setActionHandler('seekto', null);
      navigator.mediaSession.setActionHandler('nexttrack', null);
      navigator.mediaSession.setActionHandler('previoustrack', null);
    };
  }, [door, calendarTitle, hasNextUnlocked, onPlayNext, onPlayPrev]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !door.hasAudio) return;
    cancelAutoPlayCountdown();
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        setAudioError('Wiedergabe konnte nicht gestartet werden. Tippe bitte nochmal auf Play.');
      }
    } else {
      audio.pause();
    }
  };

  const skipBy = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    cancelAutoPlayCountdown();
    const max = Number.isFinite(audio.duration) ? audio.duration : 0;
    const next = Math.min(max || Infinity, Math.max(0, audio.currentTime + delta));
    audio.currentTime = next;
    setCurrentTime(next);
    onSavePosition(door.day, next);
  };

  const handleSeek = (val: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    cancelAutoPlayCountdown();
    audio.currentTime = val;
    setCurrentTime(val);
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    onChangePlaybackRate(next);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="chapter-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#040812]/80 p-3 backdrop-blur-md sm:items-center sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in relative w-full max-w-lg overflow-hidden rounded-3xl border border-amber-300/30 bg-gradient-to-b from-[#14233f] via-[#0e1a30] to-[#0a1324] p-6 shadow-[0_28px_90px_rgba(0,0,0,0.75)] sm:p-7">
        {/* Warm glow top accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-amber-400/20 blur-3xl"
        />

        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Schließen"
          className="absolute top-4 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-amber-200/15 bg-[#081223]/70 text-amber-100/75 transition hover:border-amber-300/40 hover:text-amber-100"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Chapter Header */}
        <div className="relative text-center">
          <p className="text-xs font-medium tracking-wide text-amber-200/80">
            Türchen {door.day} · {door.day}. Dezember
          </p>

          <h2
            id="chapter-modal-title"
            className="font-serif-display mt-3 text-2xl font-semibold text-amber-100 sm:text-3xl"
          >
            {door.title || `Kapitel ${door.day}`}
          </h2>

          {door.note && (
            <p className="mt-2 text-sm leading-relaxed text-amber-100/75">{door.note}</p>
          )}
        </div>

        {/* Audio Player Area */}
        <div className="relative mt-6">
          {!door.hasAudio ? (
            <div className="rounded-2xl border border-amber-200/15 bg-[#091224]/75 px-5 py-7 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/12 text-amber-300">
                <Music2 className="h-6 w-6" />
              </div>
              <p className="text-sm font-medium text-amber-100">
                Dieses Kapitel wird gerade noch eingesprochen… ✨
              </p>
              <p className="mt-1.5 text-xs text-amber-100/55">
                Die nächste Spur für Türchen {door.day} ist bald bereit.
              </p>
            </div>
          ) : (
            <>
              <audio
                ref={audioRef}
                src={audioSrc}
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const audio = e.currentTarget;
                  if (Number.isFinite(audio.duration) && audio.duration > 0) {
                    setDuration(audio.duration);
                  }
                  setIsLoading(false);
                  audio.playbackRate = playbackRate;
                  if (restoredForDayRef.current !== door.day) {
                    restoredForDayRef.current = door.day;
                    const startPos = initialPositionRef.current;
                    if (startPos > 2 && startPos < (audio.duration || 0) - 3) {
                      audio.currentTime = startPos;
                      setCurrentTime(startPos);
                    }
                  }
                  if (shouldAutoPlayRef.current) {
                    shouldAutoPlayRef.current = false;
                    void audio.play().catch(() => {
                      setIsPlaying(false);
                      setAudioError(
                        'Wiedergabe konnte nicht automatisch gestartet werden. Tippe bitte auf Play.',
                      );
                    });
                  }
                }}
                onDurationChange={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) {
                    setDuration(d);
                  }
                }}
                onCanPlay={() => setIsLoading(false)}
                onWaiting={() => setIsLoading(true)}
                onPlaying={() => {
                  cancelAutoPlayCountdown();
                  setIsLoading(false);
                  setIsPlaying(true);
                  setAudioError(null);
                  if ('mediaSession' in navigator) {
                    navigator.mediaSession.playbackState = 'playing';
                  }
                }}
                onPause={() => {
                  setIsPlaying(false);
                  if (audioRef.current) {
                    onSavePosition(door.day, audioRef.current.currentTime);
                  }
                  if ('mediaSession' in navigator) {
                    navigator.mediaSession.playbackState = 'paused';
                  }
                }}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  const d = e.currentTarget.duration;
                  setCurrentTime(t);
                  if (Number.isFinite(d) && d > 0 && d !== duration) {
                    setDuration(d);
                  }
                  if (isLoading && !e.currentTarget.paused) {
                    setIsLoading(false);
                  }
                  if (Math.floor(t) % 3 === 0) {
                    onSavePosition(door.day, t);
                  }
                  if (d > 0 && t / d >= 0.92) {
                    onMarkCompleted(door.day);
                  }
                }}
                onEnded={() => {
                  setIsPlaying(false);
                  onMarkCompleted(door.day);
                  onSavePosition(door.day, 0);
                  if (autoPlayNext && hasNextUnlocked) {
                    setAutoPlayTargetAt(Date.now() + AUTOPLAY_NEXT_DELAY_MS);
                    setAutoPlayCountdown(Math.ceil(AUTOPLAY_NEXT_DELAY_MS / 1000));
                  }
                }}
                onError={() => {
                  setIsLoading(false);
                  setIsPlaying(false);
                  setAudioError('Die Audiodatei konnte nicht geladen werden.');
                }}
              />

              {/* Scrubber */}
              <div className="rounded-2xl border border-amber-200/15 bg-[#081224]/80 p-4 sm:p-5">
                <div className="relative flex items-center">
                  <div className="pointer-events-none absolute right-0 left-0 h-1.5 overflow-hidden rounded-full bg-amber-100/15">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-300 to-amber-200"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={duration || 100}
                    step={0.5}
                    value={Math.min(currentTime, duration || 100)}
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    aria-label="Wiedergabeposition"
                    className="advent-slider relative z-10 h-5 w-full"
                  />
                </div>

                <div className="mt-1.5 flex justify-between text-xs font-medium tabular-nums text-amber-100/60">
                  <span>{formatTime(currentTime)}</span>
                  <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
                </div>

                {/* Main Transport Controls */}
                <div className="mt-4 flex items-center justify-center gap-5">
                  <button
                    type="button"
                    onClick={() => skipBy(-15)}
                    aria-label="15 Sekunden zurück"
                    className="flex flex-col items-center gap-0.5 rounded-xl p-2 text-amber-100/75 transition hover:bg-amber-200/10 hover:text-amber-100 active:scale-95"
                  >
                    <RotateCcw className="h-5 w-5" />
                    <span className="text-[10px] font-semibold">15s</span>
                  </button>

                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Abspielen'}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-amber-500 text-[#1b1204] shadow-[0_8px_30px_rgba(245,158,11,0.45)] transition hover:brightness-105 active:scale-95"
                  >
                    {isLoading ? (
                      <Loader2 className="h-7 w-7 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="h-7 w-7 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-7 w-7 fill-current" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => skipBy(15)}
                    aria-label="15 Sekunden vor"
                    className="flex flex-col items-center gap-0.5 rounded-xl p-2 text-amber-100/75 transition hover:bg-amber-200/10 hover:text-amber-100 active:scale-95"
                  >
                    <RotateCw className="h-5 w-5" />
                    <span className="text-[10px] font-semibold">15s</span>
                  </button>
                </div>

                {audioError && (
                  <p className="mt-3 text-center text-xs text-rose-300">{audioError}</p>
                )}

                {/* Secondary Controls: Speed + Auto-Play Next */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-amber-200/10 pt-3.5 text-xs">
                  <button
                    type="button"
                    onClick={cycleSpeed}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200/15 bg-amber-200/8 px-3 py-1.5 font-semibold text-amber-100 transition hover:border-amber-300/35 hover:bg-amber-200/15"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-amber-300" />
                    {playbackRate}× Tempo
                  </button>

                  <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-xl border border-amber-200/15 bg-amber-200/8 px-3 py-1.5 font-medium text-amber-100/85 transition hover:border-amber-300/35 hover:bg-amber-200/15">
                    <input
                      type="checkbox"
                      checked={autoPlayNext}
                      onChange={(e) => onToggleAutoPlayNext(e.target.checked)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`flex h-4 w-4 items-center justify-center rounded-md border transition peer-focus-visible:ring-2 peer-focus-visible:ring-amber-300/60 ${
                        autoPlayNext
                          ? 'border-amber-300/80 bg-gradient-to-br from-amber-300 via-amber-400 to-amber-500 text-[#1b1204] shadow-[0_0_10px_rgba(245,158,11,0.35)]'
                          : 'border-amber-200/30 bg-[#0a1324]/80 text-transparent'
                      }`}
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                    <span>Nächstes Kapitel automatisch</span>
                  </label>
                </div>
              </div>
            </>
          )}

          {/* Next Unlocked Chapter Button */}
          {hasNextUnlocked && (
            <div className="mt-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  cancelAutoPlayCountdown();
                  shouldAutoPlayRef.current = true;
                  onPlayNext();
                }}
                className={`flex flex-1 items-center justify-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-medium text-amber-100 transition ${
                  autoPlayCountdown !== null
                    ? 'border-amber-300/45 bg-amber-300/15 hover:bg-amber-300/20'
                    : 'border-amber-300/20 bg-amber-300/8 hover:border-amber-300/40 hover:bg-amber-300/15'
                }`}
              >
                <span>
                  {autoPlayCountdown !== null
                    ? `Türchen ${door.day + 1} startet in ${autoPlayCountdown} s …`
                    : `Weiter zu Türchen ${door.day + 1}`}
                </span>
                <SkipForward className="h-4 w-4 shrink-0 text-amber-300" />
              </button>
              {autoPlayCountdown !== null && (
                <button
                  type="button"
                  onClick={cancelAutoPlayCountdown}
                  className="shrink-0 rounded-2xl border border-amber-200/20 bg-[#081224]/80 px-3.5 py-2.5 text-sm font-medium text-amber-100/80 transition hover:border-amber-300/40 hover:text-amber-100"
                >
                  Abbrechen
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
