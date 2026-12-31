import type { Wine } from '../db';
import { wineTone } from '../lib/wineTone';

/** Foto der Flasche – oder, wenn es keins gibt, ein gestaltetes Etikett in der Farbe des Weins. */
export function WineImage({ wine, size, className = '' }: {
  wine: Wine;
  size: 'klein' | 'kachel' | 'gross';
  className?: string;
}) {
  if (wine.image) {
    return (
      <img
        src={wine.image}
        alt={size === 'gross' ? `Foto: ${wine.name}` : ''}
        decoding="async"
        className={`object-cover ${className}`}
      />
    );
  }

  const tone = wineTone(wine.farbe);
  if (size === 'klein') {
    return (
      <div aria-hidden className={`flex items-center justify-center ${className}`} style={{ background: tone.bg, color: tone.fg }}>
        <span className="font-label text-2xl font-semibold">{wine.jahrgang || wine.name.charAt(0)}</span>
      </div>
    );
  }

  const gross = size === 'gross';
  return (
    <div aria-hidden className={`flex items-end ${className}`} style={{ background: tone.bg }}>
      {/* Das Etikett sitzt wie auf der Flasche im unteren Teil */}
      <div className={`w-full mx-[9%] rounded-[3px] overflow-hidden bg-white text-ink flex flex-col items-center justify-between text-center ${gross ? 'h-[72%] px-5 py-6 mb-[9%]' : 'h-[68%] px-2 py-3 mb-[9%]'}`}>
        <span className={`font-label font-semibold leading-none ${gross ? 'text-5xl' : 'text-3xl'}`} style={{ color: wine.farbe === 'Rot' ? tone.bg : undefined }}>
          {wine.jahrgang || wine.farbe || 'Wein'}
        </span>
        <span className={`font-label leading-[1.05] pb-[0.15em] line-clamp-3 break-words max-w-full ${gross ? 'text-3xl' : 'text-lg md:text-xl'}`}>{wine.name}</span>
        <span className={`truncate max-w-full ${gross ? 'text-sm' : 'text-xs'}`}>{wine.anbaugebiet || wine.land || '\u00a0'}</span>
      </div>
    </div>
  );
}
