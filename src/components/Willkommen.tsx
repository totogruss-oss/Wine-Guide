import { Link } from 'react-router-dom';
import { Camera, Loader2 } from 'lucide-react';
import type { Wine } from '../db';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { WineImage } from './WineImage';

const BEISPIELE: { wine: Wine; lage: string }[] = [
  { wine: { name: 'Riesling', farbe: 'Weiß', jahrgang: 2023, anbaugebiet: 'Mosel', createdAt: 0 }, lage: '-rotate-6 translate-x-5 translate-y-3' },
  { wine: { name: 'Primitivo', farbe: 'Rot', jahrgang: 2020, anbaugebiet: 'Apulien', createdAt: 0 }, lage: 'z-10' },
  { wine: { name: 'Grenache', farbe: 'Rosé', jahrgang: 2024, anbaugebiet: 'Provence', createdAt: 0 }, lage: 'rotate-6 -translate-x-5 translate-y-3' },
];

/** Erster Start: ein Satz, ein Knopf, der direkt zum ersten Foto führt. */
export function Willkommen() {
  const { state, lastSyncAt } = useSyncStatus();

  // Frisch angemeldet: Die Weine sind da, nur noch nicht auf diesem Gerät
  if (state === 'syncing' && !lastSyncAt) {
    return (
      <div role="status" className="py-24 flex flex-col items-center gap-4 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-brand" />
        <p className="font-label text-3xl leading-tight">Eure Weine werden geladen …</p>
      </div>
    );
  }

  return (
    <div className="-mx-4 md:mx-0 -mt-5 -mb-10 md:my-0 min-h-[calc(100dvh-8.25rem-env(safe-area-inset-bottom))] md:min-h-0 px-6 py-6 min-[380px]:py-10 md:py-16 md:rounded-lg bg-brand-soft text-center flex flex-col items-center justify-center">
      <div aria-hidden className="flex justify-center mb-7 min-[380px]:mb-10">
        {BEISPIELE.map(({ wine, lage }) => (
          <WineImage key={wine.name} wine={wine} size="kachel" className={`w-26 min-[380px]:w-32 aspect-[4/5] shrink-0 rounded-md shadow-[0_8px_20px_rgb(18_46_37/0.22)] ${lage}`} />
        ))}
      </div>
      <h1 className="font-label text-4xl min-[380px]:text-[2.75rem] font-semibold leading-none">Welcher Wein war das nochmal?</h1>
      <p className="mt-4 text-lg leading-snug max-w-[34ch] mx-auto">
        Fotografiert das Etikett, gebt ihm eure Noten und findet jeden guten Wein wieder.
      </p>
      <Link to="/new" className="mt-6 min-[380px]:mt-8 w-full max-w-sm h-14 px-6 rounded-full bg-brand text-white text-lg font-semibold inline-flex items-center justify-center gap-2.5 hover:bg-brand-deep transition-colors">
        <Camera className="w-6 h-6" /> Ersten Wein eintragen
      </Link>
      {state === 'signedOut' && (
        <p className="mt-5">
          Ihr habt schon Weine gesammelt?{' '}
          <Link to="/settings" className="inline-block py-2 font-semibold text-brand underline underline-offset-4">Anmelden</Link>
        </p>
      )}
    </div>
  );
}
