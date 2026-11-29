import { useState, type CSSProperties } from 'react';
import {
  Lock,
  Headphones,
  Check,
  Sparkles,
  Star,
  TreePine,
  Snowflake,
  Gift,
  Bell,
  Moon,
  Heart,
} from 'lucide-react';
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
  { tx: '-42px', ty: '-48px', size: 10 },
  { tx: '44px', ty: '-44px', size: 12 },
  { tx: '-52px', ty: '6px', size: 9 },
  { tx: '52px', ty: '8px', size: 11 },
  { tx: '-30px', ty: '46px', size: 8 },
  { tx: '34px', ty: '44px', size: 10 },
  { tx: '0px', ty: '-56px', size: 13 },
  { tx: '4px', ty: '52px', size: 9 },
];

// Harmonious storybook Christmas palette (3 distinct colors: night blue, pine green, bordeaux)
const LOCKED_PALETTES = [
  'from-[#152642] via-[#0f1d35] to-[#0a1324] border-sky-200/18 hover:border-amber-200/35', // Winter night blue
  'from-[#132c2a] via-[#0e2120] to-[#091616] border-emerald-200/18 hover:border-amber-200/35', // Pine forest green
  'from-[#2d1621] via-[#201019] to-[#140a10] border-rose-200/18 hover:border-amber-200/35', // Warm mulled-wine bordeaux
];

const UNLOCKED_PALETTES = [
  'from-[#1f2e4a] via-[#17233a] to-[#10182a]',
  'from-[#1a3732] via-[#122825] to-[#0b1a18]',
  'from-[#3b1c28] via-[#2b141e] to-[#1c0d14]',
];

// Arranged so adjacent doors never share the same color in 3-col or 6-col grids
const DOOR_COLOR_PATTERN = [
  0, 1, 2, 1, 2, 0,
  2, 0, 1, 0, 1, 2,
  0, 1, 2, 1, 2, 0,
  2, 0, 1, 0, 1, 2,
];

function DoorMotif({ day, unlocked }: { day: number; unlocked: boolean }) {
  const cls = `pointer-events-none absolute -right-1.5 -bottom-1.5 h-12 w-12 sm:h-14 sm:w-14 transition-opacity duration-300 ${
    unlocked ? 'text-amber-300/16' : 'text-amber-100/8'
  }`;

  if (day === 24) {
    return <Star className={unlocked ? `${cls} text-amber-300/25` : cls} strokeWidth={1.3} />;
  }
  switch (day % 6) {
    case 0:
      return <TreePine className={cls} strokeWidth={1.25} />;
    case 1:
      return <Snowflake className={cls} strokeWidth={1.25} />;
    case 2:
      return <Bell className={cls} strokeWidth={1.25} />;
    case 3:
      return <Gift className={cls} strokeWidth={1.25} />;
    case 4:
      return <Moon className={cls} strokeWidth={1.25} />;
    default:
      return <Heart className={cls} strokeWidth={1.25} />;
  }
}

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

  const isSpecial24 = door.day === 24 && door.unlocked;
  const paletteIdx = DOOR_COLOR_PATTERN[(door.day - 1) % DOOR_COLOR_PATTERN.length];

  const handleClick = () => {
    if (!door.unlocked) {
      setWiggling(false);
      window.requestAnimationFrame(() => setWiggling(true));
      onLockedTap(door);
      return;
    }

    setShowSparkles(true);
    window.setTimeout(() => setShowSparkles(false), 950);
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
      {/* Sparkle burst on open */}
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
                className="sparkle-particle absolute rounded-full bg-amber-200 shadow-[0_0_14px_4px_rgba(251,191,36,0.95)]"
              />
            );
          })}
        </div>
      )}

      {/* Recessed warm interior behind the door */}
      <div
        className={`absolute inset-0 overflow-hidden rounded-2xl border transition-all duration-500 ${
          door.unlocked
            ? isOpening
              ? 'border-amber-300/70 bg-gradient-to-br from-amber-300/55 via-amber-500/40 to-[#241707] shadow-[0_0_40px_rgba(251,191,36,0.45),inset_0_0_36px_rgba(254,243,199,0.55)]'
              : 'border-amber-300/35 bg-gradient-to-br from-amber-500/35 via-amber-700/25 to-[#1b1409] shadow-[inset_0_0_32px_rgba(251,191,36,0.4)]'
            : 'border-slate-700/40 bg-[#081020]'
        }`}
      >
        {door.unlocked && (
          <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-200/30 shadow-[0_0_26px_rgba(251,191,36,0.75)]">
              <Headphones className="h-5 w-5 text-amber-100" />
            </div>
            <span className="mt-1.5 line-clamp-2 text-[11px] font-medium leading-tight text-amber-50">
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
        {/* Front Face of the Door (100% opaque so interior never bleeds through) */}
        <div
          className={`door-front absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-2xl border p-2 transition-all duration-300 ${
            !door.unlocked
              ? isSpecial24
                ? 'border-amber-300/45 bg-gradient-to-br from-[#351b26] via-[#221428] to-[#12162a] shadow-[0_10px_28px_rgba(245,158,11,0.12)] hover:border-amber-300/65'
                : `bg-gradient-to-br ${LOCKED_PALETTES[paletteIdx]} shadow-[0_8px_22px_rgba(0,0,0,0.42)]`
              : door.isToday && !isOpened
                ? 'animate-today-glow border-amber-300/85 bg-gradient-to-br from-[#452e11] via-[#2c1d0c] to-[#1a1208]'
                : isOpened
                  ? `border-amber-300/45 bg-gradient-to-br ${UNLOCKED_PALETTES[paletteIdx]} shadow-[0_10px_28px_rgba(0,0,0,0.45)]`
                  : `border-amber-300/55 bg-gradient-to-br ${UNLOCKED_PALETTES[paletteIdx]} shadow-[0_10px_28px_rgba(245,158,11,0.18)] hover:border-amber-300/80 hover:brightness-110`
          }`}
        >
          {/* Decorative inner frame */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-1.5 rounded-xl border ${
              door.unlocked
                ? 'border-amber-300/28'
                : isSpecial24
                  ? 'border-amber-300/30'
                  : 'border-amber-100/10'
            }`}
          />

          {/* Subtle Christmas embossed motif */}
          <DoorMotif day={door.day} unlocked={door.unlocked} />

          {/* Top badge (Today / Completed / Locked) */}
          <div className="absolute top-2 right-2 left-2 flex items-center justify-between">
            {door.isToday && door.unlocked ? (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-300/25 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-100">
                <Sparkles className="h-2.5 w-2.5 text-amber-200" />
                Heute
              </span>
            ) : isSpecial24 ? (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-300/90">
                <Star className="h-3 w-3 fill-amber-300/60" />
              </span>
            ) : (
              <span />
            )}

            {!door.unlocked ? (
              <Lock className="h-3.5 w-3.5 text-amber-100/35" />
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
            className={`font-serif-display relative z-10 font-bold tracking-tight transition-transform duration-300 group-hover:scale-105 ${
              isSpecial24 ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl'
            } ${
              !door.unlocked
                ? isSpecial24
                  ? 'text-amber-200/85 drop-shadow-[0_0_10px_rgba(251,191,36,0.28)]'
                  : 'text-amber-100/55'
                : door.isToday && !isOpened
                  ? 'text-amber-200 drop-shadow-[0_0_14px_rgba(251,191,36,0.6)]'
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
                : isSpecial24
                  ? 'bg-amber-300/50'
                  : 'bg-amber-100/25'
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
