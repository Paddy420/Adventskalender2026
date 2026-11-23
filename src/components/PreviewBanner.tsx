import { Eye } from 'lucide-react';

interface PreviewBannerProps {
  year: number;
  simulatedDate: string | null;
  onSelectDate: (date: string | null) => void;
}

export function PreviewBanner({ year, simulatedDate, onSelectDate }: PreviewBannerProps) {
  const presets = [
    { label: 'Vor Advent (28.11.)', value: `${year}-11-28` },
    { label: '1. Dez', value: `${year}-12-01` },
    { label: '12. Dez', value: `${year}-12-12` },
    { label: '24. Dez', value: `${year}-12-24` },
  ];

  return (
    <div className="relative z-20 border-b border-amber-400/25 bg-amber-950/80 px-3 py-2 text-xs text-amber-100 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium text-amber-200">
          <Eye className="h-3.5 w-3.5 text-amber-300" />
          <span>Vorschau-Modus</span>
          {simulatedDate && (
            <span className="rounded-md bg-amber-400/20 px-1.5 py-0.5 font-mono text-[11px] text-amber-100">
              {simulatedDate}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((p) => {
            const active = simulatedDate === p.value;
            return (
              <button
                key={p.value}
                type="button"
                onClick={() => onSelectDate(p.value)}
                className={`rounded-lg px-2 py-1 transition ${
                  active
                    ? 'bg-amber-400 font-semibold text-[#1a1104]'
                    : 'bg-amber-200/10 text-amber-100/85 hover:bg-amber-200/20'
                }`}
              >
                {p.label}
              </button>
            );
          })}
          <input
            type="date"
            aria-label="Testdatum wählen"
            value={simulatedDate ?? ''}
            onChange={(e) => onSelectDate(e.target.value || null)}
            className="rounded-lg border border-amber-300/25 bg-[#0a1324] px-2 py-0.5 text-xs text-amber-100 outline-none"
          />
        </div>
      </div>
    </div>
  );
}
