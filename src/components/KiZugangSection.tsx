import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2 } from 'lucide-react';
import { Abschnitt, KNOPF_HAUPT, KNOPF_NEBEN } from './Abschnitt';
import { BESCHRIFTUNG, FELD } from './FormFields';
import { getApiKey, maskApiKey, pruefeApiKey, setApiKey } from '../lib/ai';

/** Einstellungen → KI-Zugang: Schlüssel einmalig einrichten, mit Prüfung */
export function KiZugangSection() {
  const [gespeichert, setGespeichert] = useState(getApiKey);
  const [bearbeiten, setBearbeiten] = useState(false);
  const [eingabe, setEingabe] = useState('');
  const [prueft, setPrueft] = useState(false);
  const [meldung, setMeldung] = useState<{ fehler: boolean; text: string } | null>(null);

  const speichern = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = eingabe.trim();
    if (!key) return;
    setPrueft(true);
    setMeldung(null);
    const ergebnis = await pruefeApiKey(key);
    setPrueft(false);
    if (ergebnis === 'ungueltig') {
      setMeldung({ fehler: true, text: 'Google erkennt diesen Schlüssel nicht. Kopiere ihn dort bitte noch einmal vollständig.' });
      return;
    }
    setApiKey(key);
    setGespeichert(key);
    setEingabe('');
    setBearbeiten(false);
    setMeldung(ergebnis === 'ok'
      ? { fehler: false, text: 'Geprüft und gespeichert. Es kann losgehen.' }
      : { fehler: true, text: 'Gespeichert, konnte aber gerade nicht geprüft werden. Bist du online?' });
  };

  const entfernen = () => {
    if (!window.confirm('KI-Zugang von diesem Gerät entfernen?')) return;
    setApiKey('');
    setGespeichert(null);
    setMeldung(null);
  };

  return (
    <Abschnitt
      titel="KI-Zugang"
      text="Damit liest die App Etiketten aus, versteht Diktate und beantwortet Fragen als Sommelier. Kostenlos, einmal pro Handy einzurichten."
    >
      {meldung && (
        <p role="status" className={`flex items-start gap-3 rounded-lg px-4 py-3 ${meldung.fehler ? 'bg-amber-100 text-amber-950' : 'bg-brand-soft text-brand-deep'}`}>
          {meldung.fehler ? <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0" /> : <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0" />}
          {meldung.text}
        </p>
      )}

      {gespeichert && !bearbeiten ? (
        <div className="space-y-4">
          <p className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-5 h-5 text-brand shrink-0" /> Eingerichtet <span className="text-muted font-normal">({maskApiKey(gespeichert)})</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => { setBearbeiten(true); setMeldung(null); }} className={KNOPF_NEBEN}>Schlüssel ändern</button>
            <button onClick={entfernen} className={`${KNOPF_NEBEN} border-transparent text-red-700`}>Entfernen</button>
          </div>
        </div>
      ) : (
        <form onSubmit={speichern} className="space-y-5">
          <ol className="list-decimal pl-5 space-y-3 marker:font-semibold">
            <li className="pl-1">
              Bei Google mit deinem Google-Konto anmelden:
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className={`${KNOPF_NEBEN} mt-2`}>
                Google-Seite öffnen <ExternalLink className="w-5 h-5" />
              </a>
            </li>
            <li className="pl-1">Dort einen Schlüssel („API Key“) erstellen und kopieren.</li>
            <li className="pl-1">Hierher zurückkommen und den Schlüssel einfügen.</li>
          </ol>
          <div className="space-y-1.5">
            <label htmlFor="ki-schluessel" className={BESCHRIFTUNG}>Dein Schlüssel</label>
            <input id="ki-schluessel" type="password" autoComplete="off" value={eingabe} onChange={e => setEingabe(e.target.value)} placeholder="Hier einfügen" className={FELD} />
            <p className="text-sm text-muted">Er bleibt auf diesem Gerät und wird nur an Google geschickt.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={prueft || !eingabe.trim()} className={KNOPF_HAUPT}>
              {prueft && <Loader2 className="w-5 h-5 animate-spin" />} {prueft ? 'Wird geprüft …' : 'Prüfen und speichern'}
            </button>
            {bearbeiten && <button type="button" onClick={() => { setBearbeiten(false); setMeldung(null); }} className={KNOPF_NEBEN}>Abbrechen</button>}
          </div>
        </form>
      )}
    </Abschnitt>
  );
}
