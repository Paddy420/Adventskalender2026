import { useState, type FormEvent } from 'react';
import { KeyRound, Sparkles, Loader2, Eye, EyeOff } from 'lucide-react';
import { loginWithCode } from '../utils/api';

interface LoginGateProps {
  title: string;
  onAuthenticated: () => void;
}

export function LoginGate({ title, onAuthenticated }: LoginGateProps) {
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim() || loading) return;

    setLoading(true);
    setError(null);
    try {
      const result = await loginWithCode(code.trim());
      if (result.ok) {
        onAuthenticated();
      } else {
        setError(result.error || 'Der Zugangscode stimmt leider nicht.');
      }
    } catch {
      setError('Verbindung fehlgeschlagen. Bitte versuche es nochmal.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative z-10 flex min-h-[82dvh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-amber-300/20 bg-[#0e1b33]/85 p-7 shadow-[0_24px_80px_rgba(0,0,0,0.6)] backdrop-blur-xl sm:p-9">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-300/35 bg-gradient-to-br from-amber-400/25 to-amber-700/15 shadow-[0_0_28px_rgba(251,191,36,0.22)]">
          <Sparkles className="h-7 w-7 text-amber-300" />
        </div>

        <h1 className="font-serif-display text-center text-3xl font-semibold tracking-tight text-amber-100">
          {title}
        </h1>
        <p className="mt-2.5 text-center text-sm leading-relaxed text-amber-100/70">
          Gib dein persönliches Zauberwort ein, um deinen Adventskalender zu öffnen.
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div>
            <label htmlFor="access-code" className="sr-only">
              Zugangscode
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-amber-300/60" />
              <input
                id="access-code"
                type={showCode ? 'text' : 'password'}
                autoComplete="current-password"
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Persönlicher Zugangscode…"
                className="w-full rounded-2xl border border-amber-200/20 bg-[#081123]/90 py-3.5 pr-11 pl-11 text-base text-amber-50 placeholder-amber-100/35 outline-none transition focus:border-amber-400/60 focus:ring-2 focus:ring-amber-400/25"
              />
              <button
                type="button"
                onClick={() => setShowCode((s) => !s)}
                aria-label={showCode ? 'Code verbergen' : 'Code anzeigen'}
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1.5 text-amber-200/55 transition hover:text-amber-100"
              >
                {showCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-center text-sm text-rose-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !code.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 px-5 py-3.5 text-base font-semibold text-[#1b1205] shadow-[0_8px_28px_rgba(245,158,11,0.35)] transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Wird geöffnet…
              </>
            ) : (
              'Kalender öffnen ✨'
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-amber-100/45">
          Du musst den Code nur einmal eingeben – dein Browser merkt ihn sich.
        </p>
      </div>
    </div>
  );
}
