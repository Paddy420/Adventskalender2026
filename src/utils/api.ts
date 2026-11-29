import type { AuthStatusResponse, CalendarResponse } from '../types';

export function getPreviewParams(): { preview: string | null; date: string | null } {
  const params = new URLSearchParams(window.location.search);
  return {
    preview: params.get('preview'),
    date: params.get('date'),
  };
}

export function buildApiUrl(path: string, overrideDate?: string | null): string {
  const { preview, date } = getPreviewParams();
  const qs = new URLSearchParams();
  if (preview) {
    qs.set('preview', preview);
    const effectiveDate = overrideDate !== undefined ? overrideDate : date;
    if (effectiveDate) {
      qs.set('date', effectiveDate);
    }
  }
  const query = qs.toString();
  return query ? `${path}?${query}` : path;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch(buildApiUrl('/api/auth/status'), { credentials: 'include' });
  if (!res.ok) {
    throw new Error('Auth-Status konnte nicht geladen werden');
  }
  return (await res.json()) as AuthStatusResponse;
}

export async function loginWithCode(code: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ code }),
  });
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) {
    return { ok: false, error: data.error || 'Der Zugangscode stimmt leider nicht.' };
  }
  return { ok: true };
}

export async function fetchCalendar(): Promise<CalendarResponse> {
  const res = await fetch(buildApiUrl('/api/calendar'), { credentials: 'include' });
  if (res.status === 401) {
    throw new Error('UNAUTHORIZED');
  }
  if (!res.ok) {
    throw new Error('Kalender konnte nicht geladen werden');
  }
  return (await res.json()) as CalendarResponse;
}

export function getAudioStreamUrl(day: number): string {
  return buildApiUrl(`/api/audio/${day}`);
}

export function getIntroAudioUrl(): string {
  return buildApiUrl('/api/audio/intro');
}
