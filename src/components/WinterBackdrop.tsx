export function WinterBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Subtle glowing crescent moon in upper right sky */}
      <div className="absolute top-12 right-6 opacity-30 sm:top-16 sm:right-14 sm:opacity-40">
        <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
          <defs>
            <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fde68a" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#fde68a" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="32" cy="32" r="30" fill="url(#moonGlow)" />
          <path
            d="M38 15C29.5 16.5 23 23.8 23 32.5C23 42.2 30.8 50 40.5 50C43.2 50 45.7 49.4 48 48.2C44.5 51.8 39.6 54 34.2 54C23.6 54 15 45.4 15 34.8C15 24.4 23.2 15.9 33.5 15.1C35.1 15 36.6 15 38 15Z"
            fill="#fef3c7"
          />
        </svg>
      </div>

      {/* Warm candlelight horizon glow behind pine forest */}
      <div
        className="absolute right-0 bottom-0 left-0 h-44 opacity-50"
        style={{
          background:
            'radial-gradient(ellipse 70% 80% at 50% 100%, rgba(245, 158, 11, 0.16), transparent 72%)',
        }}
      />

      {/* Layered snowy winter pine silhouette along bottom */}
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
        className="absolute right-0 bottom-0 left-0 h-24 w-full opacity-55 sm:h-32"
      >
        {/* Distant hills */}
        <path
          d="M0 130 Q 240 88 480 118 T 960 112 T 1440 124 L 1440 160 L 0 160 Z"
          fill="#0c192e"
        />
        {/* Pine tree silhouettes */}
        <path
          d="M0 160 L0 126 L28 92 L46 116 L68 78 L92 118 L118 86 L142 126 L185 128 L210 94 L234 126 L278 130 L306 84 L334 128 L390 134 L420 98 L448 134 L520 138 L552 104 L582 136 L660 140 L700 108 L735 140 L820 138 L856 96 L888 136 L955 132 L988 86 L1020 130 L1085 132 L1116 92 L1144 128 L1205 126 L1236 80 L1266 122 L1315 124 L1348 84 L1378 122 L1412 94 L1440 124 L1440 160 Z"
          fill="#060d1a"
        />
        {/* Subtle snow ridge */}
        <path
          d="M0 152 Q 360 134 720 148 T 1440 144 L 1440 160 L 0 160 Z"
          fill="#11213b"
          opacity="0.65"
        />
      </svg>
    </div>
  );
}
