import { useState, type CSSProperties } from 'react';
import { Lock, Headphones, Check, Sparkles, Star } from 'lucide-react';
import type { DoorData } from '../types';

interface AdventDoorProps {
  door: DoorData;
  isOpened: boolean;
  isCompleted: boolean;
  isOpening: boolean;
  onLockedTap: (door: DoorData) => void;
  onOpenDoor: (door: DoorData) => void;
}

const SPARKLES = [
  { tx: '-38px', ty: '-44px', size: 10 },
  { tx: '40px', ty: '-42px', size: 12 },
  { tx: '-48px', ty: '6px', size: 9 },
  { tx: '48px', ty: '8px', size: 11 },
  { tx: '-26px', ty: '42px', size: 8 },
  { tx: '30px', ty: '40px', size: 10 },
  { tx: '0px', ty: '-52px', size: 13 },
  { tx: '4px', ty: '48px', size: 9 },
];

export function AdventDoor({
  door,
  isOpened,
  isCompleted,
  isOpening,
  onLockedTap,
  onOpenDoor,
}: AdventDoorProps) {
  const [wiggling, setWiggling] = useState(false);
  const [showSparkles, setShowSparkles] = useState(false);

  const isSpecial24 = door.day === 24;

  const handleClick = () => {
    if (!door.unlocked) {
      setWiggling(false);
      window.requestAnimationFrame(() => setWiggling(true));
      onLockedTap(door);
      return;
    }

    if (!isOpened) {
      setShowSparkles(true);
      window.setTimeout(() => setShowSparkles(false), 900);
    }
    onOpenDoor(door);
  };

  // Visual state of the 3D door leaf
  const leafTransformClass = isOpening
    ? 'door-leaf-open'
    : isOpened && door.unlocked
      ? 'door-leaf-ajar'
      : '';

  return (
    <div
      className={`door-scene relative aspect-square select-none ${wiggling ? 'animate-door-wiggle' : ''}`}
      onAnimationEnd={() => setWiggling(false)}
    >
      {/* Sparkle burst on first open */}
      {showSparkles && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
        >
          {SPARKLES.map((sp, i) => {
            const style: CSSProperties = {
              ['--tx' as string]: sp.tx,
              ['--ty' as string]: sp.ty,
              width: sp.size,
              height: sp.size,
            };
            return (
              <span
                key={i}
                style={style}
                className="sparkle-particle absolute rounded-full bg-amber-200 shadow-[0_0_12px_3px_rgba(251,191,36,0.9)]"
              />
            );
          })}
        </div>
      )}

      {/* Recessed warm interior behind the door */}
      <div
        className={`absolute inset-0 overflow-hidden rounded-2xl border transition-all duration-500 ${
          door.unlocked
            ? 'border-amber-300/35 bg-gradient-to-br from-amber-500/35 via-amber-700/25 to-[#1b1409] shadow-[inset_0_0_32px_rgba(251,191,36,0.4)]'
            : 'border-slate-700/40 bg-[#081020]'
        }`}
      >
        {door.unlocked && (
          <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-300/25 shadow-[0_0_24px_rgba(251,191,36,0.65)]">
              <Headphones className="h-5 w-5 text-amber-200" />
            </div>
            <span className="mt-1.5 line-clamp-2 text-[11px] font-medium leading-tight text-amber-100/95">
              {door.title ?? `Kapitel ${door.day}`}
            </span>
          </div>
        )}
      </div>

      {/* Swinging 3D Door Leaf */}
      <button
        type="button"
        onClick={handleClick}
        aria-label={
          door.unlocked
            ? `Türchen ${door.day}${door.isToday ? ' (Heute)' : ''} öffnen`
            : `Türchen ${door.day} noch verschlossen, öffnet in ${door.daysUntilUnlock} ${
                door.daysUntilUnlock === 1 ? 'Tag' : 'Tagen'
              }`
        }
        className={`door-leaf group absolute inset-0 z-10 w-full cursor-pointer rounded-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${leafTransformClass}`}
      >
        {/* Front Face of the Door */}
        <div
          className={`door-front absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-2xl border p-2 transition-all duration-300 ${
            !door.unlocked
              ? isSpecial24
                ? 'border-amber-300/30 bg-gradient-to-br from-[#1b2944] via-[#121e36] to-[#0b1325] shadow-[0_8px_24px_rgba(0,0,0,0.45)] hover:border-amber-300/45'
                : 'border-slate-400/15 bg-gradient-to-br from-[#14233d] via-[#0f1b32] to-[#0a1324] shadow-[0_8px_22px_rgba(0,0,0,0.4)] hover:border-slate-300/25'
              : door.isToday && !isOpened
                ? 'animate-today-glow border-amber-300/80 bg-gradient-to-br from-[#3a2810] via-[#271b0d] to-[#1a1209]'
                : isOpened
                  ? 'border-amber-300/40 bg-gradient-to-br from-[#282018] via-[#1c1a1c] to-[#121829] shadow-[0_10px_28px_rgba(0,0,0,0.45)]'
                  : 'border-amber-300/50 bg-gradient-to-br from-[#23222b] via-[#192236] to-[#11192b] shadow-[0_10px_28px_rgba(245,158,11,0.16)] hover:border-amber-300/75 hover:brightness-110'
          }`}
        >
          {/* Decorative inner frame */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-1.5 rounded-xl border ${
              door.unlocked
                ? 'border-amber-300/25'
                : isSpecial24
                  ? 'border-amber-300/20'
                  : 'border-amber-100/8'
            }`}
          />

          {/* Top badge (Today / Completed / Locked) */}
          <div className="absolute top-2 right-2 left-2 flex items-center justify-between">
            {door.isToday && door.unlocked ? (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-300/20 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-200">
                <Sparkles className="h-2.5 w-2.5" />
                Heute
              </span>
            ) : isSpecial24 ? (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-300/75">
                <Star className="h-3 w-3 fill-amber-300/40" />
              </span>
            ) : (
              <span />
            )}

            {!door.unlocked ? (
              <Lock className="h-3.5 w-3.5 text-slate-400/50" />
            ) : isCompleted ? (
              <span
                title="Angehört"
                className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400/20 text-emerald-300"
              >
                <Check className="h-3 w-3 stroke-[2.6]" />
              </span>
            ) : isOpened ? (
              <span
                title="Geöffnet"
                className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-400/20 text-amber-200"
              >
                <Headphones className="h-3 w-3" />
              </span>
            ) : null}
          </div>

          {/* Door Number */}
          <span
            className={`font-serif-display font-bold tracking-tight transition-transform duration-300 group-hover:scale-105 ${
              isSpecial24 ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl'
            } ${
              !door.unlocked
                ? isSpecial24
                  ? 'text-amber-200/65'
                  : 'text-amber-100/45'
                : door.isToday && !isOpened
                  ? 'text-amber-200 drop-shadow-[0_0_14px_rgba(251,191,36,0.55)]'
                  : 'text-amber-100'
            }`}
          >
            {door.day}
          </span>

          {/* Tiny golden doorknob on right edge */}
          <span
            aria-hidden="true"
            className={`absolute top-1/2 right-2.5 h-2 w-2 -translate-y-1/2 rounded-full transition ${
              door.unlocked
                ? 'bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.85)]'
                : 'bg-slate-500/45'
            }`}
          />
        </div>

        {/* Back Face of the Door (visible while swinging open) */}
        <div
          aria-hidden="true"
          className="door-back absolute inset-0 rounded-2xl border border-amber-300/25 bg-gradient-to-br from-[#231910] to-[#120e09]"
        />
      </button>
    </div>
  );
}
