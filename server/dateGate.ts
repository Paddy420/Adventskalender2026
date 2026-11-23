export interface CalendarDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number;
  minute: number;
  second: number;
}

export interface GateStatus {
  effectiveDateIso: string;
  dateParts: CalendarDateParts;
  maxUnlockedDay: number;
  todayDay: number | null; // 1..24 if today is Dec 1..24 of calendarYear, else null
  isBeforeAdvent: boolean;
  isAfterAdvent: boolean;
  adventStartIso: string;
  previewMode: boolean;
  simulatedDate: string | null;
}

export function getDatePartsInTimezone(date: Date, timeZone: string): CalendarDateParts {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);

  const hour = get('hour');
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: hour === 24 ? 0 : hour,
    minute: get('minute'),
    second: get('second'),
  };
}

/**
 * Computes the UTC Date corresponding to YYYY-MM-DD 00:00:00 in the given IANA timezone.
 */
export function getMidnightUtcForTimezone(year: number, month: number, day: number, timeZone: string): Date {
  const approxUtc = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  const tzParts = getDatePartsInTimezone(approxUtc, timeZone);
  const tzAsUtcMs = Date.UTC(
    tzParts.year,
    tzParts.month - 1,
    tzParts.day,
    tzParts.hour,
    tzParts.minute,
    tzParts.second,
  );
  const offsetMs = tzAsUtcMs - approxUtc.getTime();
  return new Date(approxUtc.getTime() - offsetMs);
}

export function parseSimulatedDate(rawDate: string | undefined): { year: number; month: number; day: number } | null {
  if (!rawDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function computeGateStatus(options: {
  now?: Date;
  calendarYear: number;
  timeZone: string;
  previewMode?: boolean;
  simulatedDateStr?: string;
}): GateStatus {
  const { calendarYear, timeZone, previewMode = false, simulatedDateStr } = options;
  const realNow = options.now ?? new Date();

  let effectiveNow = realNow;
  let dateParts: CalendarDateParts;
  let simulatedDate: string | null = null;

  if (previewMode && simulatedDateStr) {
    const parsed = parseSimulatedDate(simulatedDateStr);
    if (parsed) {
      simulatedDate = `${String(parsed.year).padStart(4, '0')}-${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`;
      // Use 12:00 local time on the simulated date for a realistic midday preview
      const midnightUtc = getMidnightUtcForTimezone(parsed.year, parsed.month, parsed.day, timeZone);
      effectiveNow = new Date(midnightUtc.getTime() + 12 * 60 * 60 * 1000);
      dateParts = {
        year: parsed.year,
        month: parsed.month,
        day: parsed.day,
        hour: 12,
        minute: 0,
        second: 0,
      };
    } else {
      dateParts = getDatePartsInTimezone(effectiveNow, timeZone);
    }
  } else {
    dateParts = getDatePartsInTimezone(effectiveNow, timeZone);
  }

  let maxUnlockedDay = 0;
  let todayDay: number | null = null;
  let isBeforeAdvent = false;
  let isAfterAdvent = false;

  if (dateParts.year < calendarYear || (dateParts.year === calendarYear && dateParts.month < 12)) {
    maxUnlockedDay = 0;
    isBeforeAdvent = true;
  } else if (dateParts.year === calendarYear && dateParts.month === 12) {
    if (dateParts.day <= 24) {
      maxUnlockedDay = dateParts.day;
      todayDay = dateParts.day;
    } else {
      maxUnlockedDay = 24;
      isAfterAdvent = true;
    }
  } else {
    maxUnlockedDay = 24;
    isAfterAdvent = true;
  }

  const adventStartUtc = getMidnightUtcForTimezone(calendarYear, 12, 1, timeZone);

  return {
    effectiveDateIso: effectiveNow.toISOString(),
    dateParts,
    maxUnlockedDay,
    todayDay,
    isBeforeAdvent,
    isAfterAdvent,
    adventStartIso: adventStartUtc.toISOString(),
    previewMode,
    simulatedDate,
  };
}

export function getDaysUntilUnlock(day: number, gate: GateStatus, calendarYear: number): number {
  if (day <= gate.maxUnlockedDay) return 0;
  const currentUtcMidnight = Date.UTC(gate.dateParts.year, gate.dateParts.month - 1, gate.dateParts.day);
  const targetUtcMidnight = Date.UTC(calendarYear, 11, day); // month 11 = December
  const diffDays = Math.round((targetUtcMidnight - currentUtcMidnight) / (24 * 60 * 60 * 1000));
  return Math.max(1, diffDays);
}
