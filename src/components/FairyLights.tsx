import type { CSSProperties } from 'react';

const BULBS = Array.from({ length: 15 }, (_, i) => {
  const x = (i / 14) * 100;
  // Gentle catenary curve across the top
  const normalized = (i - 7) / 7;
  const y = 24 - normalized * normalized * 16;
  const colors = ['#fde68a', '#f87171', '#fbbf24', '#34d399', '#fed7aa', '#fbbf24'];
  return {
    id: i,
    x,
    y,
    color: colors[i % colors.length],
    duration: `${2.4 + (i % 5) * 0.55}s`,
    delay: `${(i % 7) * 0.35}s`,
  };
});

export function FairyLights() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative mx-auto h-10 w-full max-w-5xl overflow-hidden opacity-90"
    >
      <svg
        viewBox="0 0 100 32"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        <path
          d="M 0 8 Q 50 32 100 8"
          fill="none"
          stroke="rgba(251, 191, 36, 0.25)"
          strokeWidth="0.35"
        />
      </svg>
      {BULBS.map((b) => {
        const style: CSSProperties = {
          left: `${b.x}%`,
          top: `${(b.y / 32) * 100}%`,
          backgroundColor: b.color,
          boxShadow: `0 0 10px 3px ${b.color}99, 0 0 22px 6px ${b.color}44`,
          ['--twinkle-duration' as string]: b.duration,
          ['--twinkle-delay' as string]: b.delay,
        };
        return (
          <span
            key={b.id}
            style={style}
            className="fairy-bulb absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
          />
        );
      })}
    </div>
  );
}
