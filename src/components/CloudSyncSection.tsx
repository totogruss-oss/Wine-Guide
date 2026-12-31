import React, { useEffect, useState } from 'react';
import { Abschnitt, KNOPF_HAUPT, KNOPF_NEBEN } from './Abschnitt';
import { BESCHRIFTUNG, FELD } from './FormFields';
import { Cloud, LogOut, RefreshCw, Loader2, CheckCircle2, AlertTriangle, CloudOff } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { syncNow, resetPullCursor, requestSync } from '../lib/sync';
import { useSyncStatus } from '../hooks/useSyncStatus';

const formatTime = (ms: number | null) =>
  ms ? new Date(ms).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'noch nie';

/** Einstellungen → Gemeinsame Datenbank: Anmelden, Status, Abmelden */
export function CloudSyncSection() {
  const status = useSyncStatus();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setUserEmail(data.session?.user.email ?? null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user.email ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setLoginError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      console.error('Anmeldung:', error);
      const unreachable = error.name === 'AuthRetryableFetchError' || (error.status ?? 0) >= 500;
      setLoginError(
        error.message === 'Invalid login credentials'
          ? 'E-Mail oder Passwort stimmt nicht.'
          : unreachable
            ? 'Die Online-Sicherung antwortet gerade nicht. Prüfe dein Internet und versuch es in ein paar Minuten noch einmal. Hilft das nicht, schau unten unter „Erweitert“.'
            : 'Die Anmeldung hat nicht geklappt. Bitte versuch es noch einmal.'
      );
      return;
    }
    setPassword('');
    resetPullCursor(); // nach dem Anmelden einmal alles abgleichen
    requestSync();
  };

  const signOut = async () => {
    if (!supabase) return;
    if (
      status.pending > 0 &&
      !window.confirm(
        `${status.pending} Änderung(en) sind noch nicht online gesichert. Sie bleiben auf diesem Gerät und werden nach der nächsten Anmeldung gesichert. Trotzdem abmelden?`
      )
    ) {
      return;
    }
    await supabase.auth.signOut();
  };

  return (
    <Abschnitt titel="Online-Sicherung">
      {!isSupabaseConfigured && (
        <p className="text-muted">
          Noch nicht eingerichtet. Eure Weine liegen nur auf diesem Gerät. Speichert deshalb ab und zu unten eine Sicherung.
        </p>
      )}

      {isSupabaseConfigured && !userEmail && (
        <form onSubmit={signIn} method="post" action="#" name="login" className="space-y-3">
          <p className="text-muted">
            Melde dich an, damit eure Weine sicher online gespeichert und auf beiden Handys abgeglichen werden.
          </p>
          <label htmlFor="wine-guide-email" className={BESCHRIFTUNG}>E-Mail</label>
          <input
            type="email"
            id="wine-guide-email"
            name="email"
            autoComplete="username"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            className={FELD}
          />
          <label htmlFor="wine-guide-password" className={BESCHRIFTUNG}>Passwort</label>
          <input
            type="password"
            id="wine-guide-password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
            className={FELD}
          />
          {loginError && <p className="text-red-700" role="alert">{loginError}</p>}
          <button
            type="submit"
            disabled={busy}
            className={KNOPF_HAUPT}
          >
            {busy && <Loader2 className="w-5 h-5 animate-spin" />} Anmelden
          </button>
        </form>
      )}

      {isSupabaseConfigured && userEmail && (
        <div className="space-y-4">
          <p>
            Angemeldet als <span className="font-medium">{userEmail}</span>
          </p>

          <div className="flex items-start gap-2 px-4 py-3 rounded-lg bg-field">
            {status.state === 'ok' && status.pending === 0 && <CheckCircle2 className="w-5 h-5 text-green-600 mt-0.5 shrink-0" />}
            {status.state === 'syncing' && <Loader2 className="w-5 h-5 text-brand animate-spin mt-0.5 shrink-0" />}
            {status.state === 'offline' && <CloudOff className="w-5 h-5 text-muted mt-0.5 shrink-0" />}
            {status.state === 'error' && <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />}
            {status.state === 'ok' && status.pending > 0 && <Cloud className="w-5 h-5 text-brand mt-0.5 shrink-0" />}
            <div>
              <p>
                {status.state === 'ok' && status.pending === 0 && 'Alle Weine sind online gesichert.'}
                {status.state === 'ok' && status.pending > 0 && `${status.pending} Änderung(en) sind noch nicht gesichert.`}
                {status.state === 'syncing' && 'Wird gesichert …'}
                {status.state === 'offline' &&
                  `Kein Internet. ${status.pending} Änderung(en) werden gesichert, sobald du wieder online bist.`}
                {status.state === 'error' && 'Das Sichern hat gerade nicht geklappt. Eure Weine sind auf diesem Gerät gespeichert, die App versucht es gleich wieder.'}
                {status.state === 'signedOut' && 'Nicht angemeldet.'}
              </p>
              <p className="text-sm text-muted mt-1">Zuletzt gesichert: {formatTime(status.lastSyncAt)}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void syncNow()}
              disabled={status.state === 'syncing'}
              className={KNOPF_NEBEN}
            >
              <RefreshCw className="w-5 h-5" /> Jetzt sichern
            </button>
            <button
              onClick={signOut}
              className={KNOPF_NEBEN}
            >
              <LogOut className="w-5 h-5" /> Abmelden
            </button>
          </div>
        </div>
      )}
    </Abschnitt>
  );
}
