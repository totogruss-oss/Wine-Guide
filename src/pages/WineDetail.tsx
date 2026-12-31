import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ExternalLink, Pencil, Share } from 'lucide-react';
import { db, type Wine } from '../db';
import { WineImage } from '../components/WineImage';
import { useGoBack } from '../hooks/useGoBack';
import { useThemeColor } from '../hooks/useThemeColor';
import { shareWine } from '../lib/share';
import { formatKaufdatum, formatPreis, rebsortenText } from '../lib/wineFields';
import { wineTone } from '../lib/wineTone';

/** Ein Wein zum Ansehen. Die Farbe des Weins bestimmt die Farbe der Seite. */
export default function WineDetail() {
  const { id } = useParams();
  const goBack = useGoBack('/');
  const wine = useLiveQuery(async () => (await db.wines.get(Number(id))) ?? null, [id]);
  const tone = wineTone(wine?.farbe);
  useThemeColor(wine ? tone.bg : undefined);

  if (wine === undefined) return null;
  if (wine === null) {
    return (
      <div className="px-4 py-24 text-center">
        <h1 className="font-label text-3xl">Diesen Wein gibt es nicht mehr</h1>
        <Link to="/" className="mt-5 inline-flex items-center h-12 px-6 rounded-full bg-brand text-white font-semibold">Zu allen Weinen</Link>
      </div>
    );
  }

  const unterzeile = [wine.jahrgang, rebsortenText(wine)].filter(Boolean).join(' · ');
  const herkunft = [wine.anbaugebiet, wine.land].filter(Boolean).join(', ');
  const knopf = 'h-11 rounded-full flex items-center justify-center gap-2 font-semibold bg-current/10 hover:bg-current/20 transition-colors focus-visible:outline-current';

  return (
    <article className="flex-1 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <header
        className="px-4 md:px-8 pt-[max(0.75rem,env(safe-area-inset-top))] pb-8 lg:sticky lg:top-0 lg:h-dvh lg:flex lg:flex-col"
        style={{ background: tone.bg, color: tone.fg }}
      >
        <div className="flex items-center gap-2">
          <button onClick={goBack} aria-label="Zurück" className={`${knopf} w-11`}><ArrowLeft className="w-5 h-5" /></button>
          <button onClick={() => void shareWine(wine)} aria-label="Wein teilen" className={`${knopf} w-11 ml-auto`}><Share className="w-5 h-5" /></button>
          <Link to={`/edit/${wine.id}`} className={`${knopf} px-4`}><Pencil className="w-4 h-4" /> Bearbeiten</Link>
        </div>

        <div className="mt-5 flex justify-center lg:flex-1 lg:min-h-0 lg:items-center">
          <WineImage
            key={wine.id}
            wine={wine}
            size="gross"
            className="flasche-aufstellen aspect-[4/5] rounded-md h-[min(46dvh,26rem)] lg:h-[min(100%,34rem)]"
          />
        </div>

        <h1 className="mt-6 font-label text-[clamp(2.5rem,10vw,3.5rem)] lg:text-5xl font-semibold leading-none tracking-[-0.01em] break-words">{wine.name}</h1>
        {unterzeile && <p className="mt-3 text-lg leading-snug">{unterzeile}</p>}
        {herkunft && <p className="text-lg leading-snug">{herkunft}</p>}
      </header>

      <div className="px-4 md:px-8 py-8 lg:py-16 lg:max-w-2xl space-y-10">
        <section aria-label="Bewertungen" className="grid grid-cols-2 divide-x divide-line">
          <Bewertung name="Kirsten" note={wine.noteKirsten} kommentar={wine.kommentarKirsten} className="pr-4" />
          <Bewertung name="Torsten" note={wine.noteTorsten} kommentar={wine.kommentarTorsten} className="pl-4" />
        </section>
        <Steckbrief wine={wine} />
      </div>
    </article>
  );
}

function Bewertung({ name, note, kommentar, className }: { name: string; note?: number; kommentar?: string; className: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <h2 className="font-semibold">{name}</h2>
      {note ? (
        <p className="mt-1 tabular-nums">
          <span className="font-label text-7xl font-semibold leading-none">{note}</span>
          <span className="ml-1.5 text-muted">von 10</span>
        </p>
      ) : (
        <p className="mt-2 text-muted">Noch keine Note</p>
      )}
      {kommentar && <p className="mt-3 leading-relaxed whitespace-pre-line break-words">{kommentar}</p>}
    </div>
  );
}

function Steckbrief({ wine }: { wine: Wine }) {
  const ziel = wine.locationCoords ? `${wine.locationCoords.lat},${wine.locationCoords.lng}` : wine.kaufort;
  const ort = ziel && (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ziel)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 text-brand underline underline-offset-4 decoration-line-strong hover:decoration-current"
    >
      {wine.kaufort || 'Auf der Karte zeigen'} <ExternalLink className="w-4 h-4 shrink-0" />
    </a>
  );

  const zeilen: [string, ReactNode][] = ([
    ['Farbe', wine.farbe],
    ['Süße', wine.geschmacksnote],
    ['Geruch', wine.geruch?.join(', ')],
    ['Geschmack', wine.geschmack?.join(', ')],
    ['Winzer', wine.winzer],
    ['Gekauft', formatKaufdatum(wine.kaufdatum)],
    ['Ort', ort],
    ['Preis', wine.preis ? formatPreis(wine.preis) : ''],
    ['Besonderes', wine.besonderheiten],
  ] as [string, ReactNode][]).filter(([, wert]) => !!wert);

  if (!zeilen.length) return null;
  return (
    <section>
      <h2 className="font-label text-3xl font-semibold leading-none mb-3">Steckbrief</h2>
      <dl className="divide-y divide-line border-y border-line">
        {zeilen.map(([titel, wert]) => (
          <div key={titel} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 py-3">
            <dt className="text-muted">{titel}</dt>
            <dd className="font-medium break-words whitespace-pre-line">{wert}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
