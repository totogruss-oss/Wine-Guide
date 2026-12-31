import { useId, useState, type InputHTMLAttributes } from 'react';
import { Plus, X } from 'lucide-react';
import { Tooltip } from './Tooltip';
import { wineTone } from '../lib/wineTone';
import { cn } from '../lib/utils';

/** Einheitliches Aussehen aller Eingabefelder (16 px Schrift, damit das iPhone nicht hineinzoomt) */
export const FELD = 'w-full h-12 px-3 bg-field border border-transparent focus:border-brand focus:bg-white rounded-lg text-base outline-none transition-colors';
export const BESCHRIFTUNG = 'block text-[15px] font-medium';

export function TextFeld({ label, className, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={BESCHRIFTUNG}>{label}</label>
      <input id={id} className={cn(FELD, className)} {...props} />
    </div>
  );
}

const FARBEN = ['Rot', 'Weiß', 'Rosé', 'Orange'];

export function FarbWahl({ value, onChange }: { value?: string; onChange: (farbe: string | undefined) => void }) {
  return (
    <div className="space-y-1.5" role="group" aria-label="Farbe">
      <span className={BESCHRIFTUNG}>Farbe</span>
      <div className="grid grid-cols-4 gap-2">
        {FARBEN.map(f => {
          const tone = wineTone(f);
          const aktiv = value === f;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={aktiv}
              onClick={() => onChange(aktiv ? undefined : f)}
              className={cn('h-16 rounded-lg flex flex-col items-center justify-center gap-1 text-sm font-medium border transition-colors', aktiv ? 'border-transparent' : 'border-line-strong hover:border-brand')}
              style={aktiv ? { background: tone.bg, color: tone.fg } : undefined}
            >
              <span className={cn('w-5 h-5 rounded-full', aktiv && 'ring-2 ring-current')} style={{ background: tone.bg }} />
              {f}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const chip = (aktiv: boolean) =>
  cn('h-11 px-4 rounded-full text-[15px] font-medium border transition-colors flex items-center gap-1.5', aktiv ? 'bg-brand text-white border-brand' : 'bg-white border-line-strong hover:border-brand');

/** Genau eine Möglichkeit aus wenigen; nochmal tippen hebt die Auswahl auf. */
export function EinfachWahl({ label, options, value, onChange }: {
  label: string;
  options: string[];
  value?: string;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <div className="space-y-1.5" role="group" aria-label={label}>
      <span className={BESCHRIFTUNG}>{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map(o => (
          <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(value === o ? undefined : o)} className={chip(value === o)}>{o}</button>
        ))}
      </div>
    </div>
  );
}

/** Mehrere Begriffe zum Antippen, dazu eigene Begriffe */
export function BegriffWahl({ label, vorschlaege, value = [], onChange }: {
  label: string;
  vorschlaege: { term: string; description: string }[];
  value?: string[];
  onChange: (value: string[]) => void;
}) {
  const [eigener, setEigener] = useState('');
  const umschalten = (term: string) =>
    onChange(value.includes(term) ? value.filter(t => t !== term) : [...value, term]);
  const hinzufuegen = () => {
    const term = eigener.trim();
    if (term && !value.includes(term)) onChange([...value, term]);
    setEigener('');
  };

  return (
    <div className="space-y-1.5" role="group" aria-label={label}>
      <span className={BESCHRIFTUNG}>{label}</span>
      <div className="flex flex-wrap gap-2">
        {vorschlaege.map(v => (
          <Tooltip key={v.term} content={v.description}>
            <button type="button" aria-pressed={value.includes(v.term)} onClick={() => umschalten(v.term)} className={chip(value.includes(v.term))}>{v.term}</button>
          </Tooltip>
        ))}
        {value.filter(t => !vorschlaege.some(v => v.term === t)).map(t => (
          <button key={t} type="button" onClick={() => umschalten(t)} aria-label={`${t} entfernen`} className={chip(true)}>
            {t} <X className="w-4 h-4" />
          </button>
        ))}
      </div>
      <div className="flex gap-2 pt-1">
        <input
          type="text"
          aria-label={`${label}: eigener Begriff`}
          value={eigener}
          onChange={e => setEigener(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); hinzufuegen(); } }}
          placeholder="Eigener Begriff …"
          className={cn(FELD, 'flex-1 min-w-0')}
        />
        <button type="button" onClick={hinzufuegen} disabled={!eigener.trim()} className="h-12 px-4 rounded-lg border border-line-strong font-medium flex items-center gap-1.5 hover:bg-field disabled:opacity-50 transition-colors">
          <Plus className="w-5 h-5" /> Hinzufügen
        </button>
      </div>
    </div>
  );
}

/** Note 1–10 und Kommentar einer Person */
export function BewertungsFeld({ name, note, kommentar, onNote, onKommentar }: {
  name: string;
  note?: number;
  kommentar?: string;
  onNote: (note: number | undefined) => void;
  onKommentar: (text: string) => void;
}) {
  const id = useId();
  return (
    <section className="space-y-3" aria-label={`Bewertung ${name}`}>
      <div className="flex items-end justify-between gap-3 min-h-11">
        <h3 className="font-label text-3xl font-semibold leading-none">{name}</h3>
        {note
          ? <button type="button" onClick={() => onNote(undefined)} className="h-11 -mb-2.5 text-sm text-muted underline underline-offset-4">Note entfernen</button>
          : <span className="text-sm text-muted">1 = schlecht, 10 = großartig</span>}
      </div>
      <div className="grid grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
          <button
            key={n}
            type="button"
            aria-label={`${name}: Note ${n}`}
            aria-pressed={note === n}
            onClick={() => onNote(n)}
            className={cn(
              'h-12 rounded-lg text-lg font-semibold tabular-nums border transition-colors',
              note === n ? 'bg-brand text-white border-brand' : note && n < note ? 'bg-brand-soft border-brand-soft text-brand' : 'bg-white border-line-strong hover:border-brand'
            )}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="space-y-1.5">
        <label htmlFor={id} className={BESCHRIFTUNG}>Kommentar</label>
        <textarea id={id} rows={2} value={kommentar || ''} onChange={e => onKommentar(e.target.value)} className={cn(FELD, 'h-auto py-2.5 resize-none field-sizing-content min-h-[4.75rem]')} />
      </div>
    </section>
  );
}
