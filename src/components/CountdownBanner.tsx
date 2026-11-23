import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';

interface CountdownBannerProps {
  adventStartIso: string;
  serverNowIso: string;
  onReachedZero?: () => void;
}

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
}

function calcTimeLeft(targetMs: number, currentMs: number): TimeLeft {
  const diff = Math.max(0, targetMs - currentMs);
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds, totalMs: diff };
}

export function CountdownBanner({ adventStartIso, serverNowIso, onReachedZero }: CountdownBannerProps) {
  const targetMs = new Date(adventStartIso).getTime();
  const [offsetMs] = useState(() => new Date(serverNowIso).getTime() - Date.now());
  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() => calcTimeLeft(targetMs, Date.now() + offsetMs));

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = calcTimeLeft(targetMs, Date.now() + offsetMs);
      setTimeLeft(next);
      if (next.totalMs <= 0) {
        window.clearInterval(id);
        onReachedZero?.();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [targetMs, offsetMs, onReachedZero]);

  const units = [
    { label: timeLeft.days === 1 ? 'Tag' : 'Tage', value: timeLeft.days },
    { label: 'Std.', value: timeLeft.hours },
    { label: 'Min.', value: timeLeft.minutes },
    { label: 'Sek.', value: timeLeft.seconds },
  ];

  return (
    <div className="mx-auto mb-7 max-w-xl rounded-3xl border border-amber-300/25 bg-gradient-to-b from-[#132341]/90 to-[#0c172c]/90 px-5 py-5 text-center shadow-[0_14px_45px_rgba(0,0,0,0.45)] backdrop-blur-md">
      <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-400/10 px-3 py-1 text-xs font-medium tracking-wide text-amber-200">
        <Sparkles className="h-3.5 w-3.5 text-amber-300" />
        Die Vorfreude steigt
      </div>
      <p className="mt-2.5 text-sm text-amber-100/80">
        Bis sich das erste Türchen unserer Geschichte öffnet:
      </p>
      <div className="mt-4 grid grid-cols-4 gap-2.5 sm:gap-3.5">
        {units.map((u) => (
          <div
            key={u.label}
            className="rounded-2xl border border-amber-200/15 bg-[#081224]/80 px-2 py-2.5 shadow-inner"
          >
            <div className="font-serif-display text-2xl font-bold text-amber-200 sm:text-3xl">
              {String(u.value).padStart(2, '0')}
            </div>
            <div className="mt-0.5 text-[11px] uppercase tracking-wider text-amber-100/55">
              {u.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
