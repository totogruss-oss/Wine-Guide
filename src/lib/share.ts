import type { Wine } from '../db';
import { rebsortenText } from './wineFields';

async function share(title: string, text: string, url?: string) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
    } catch (err) {
      // Abbrechen durch den Nutzer ist kein Fehler
      if ((err as Error).name !== 'AbortError') console.error('Teilen fehlgeschlagen:', err);
    }
    return;
  }
  const body = url ? `${text}\n${url}` : text;
  window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

export function shareWine(wine: Wine) {
  const notizen = [wine.kommentarKirsten, wine.kommentarTorsten].filter(Boolean).join(' ');
  const text = [
    `Schau dir diesen Wein an: ${wine.name} (${wine.jahrgang || 'Ohne Jahrgang'})`,
    `Rebsorte: ${rebsortenText(wine) || '-'}`,
    `Bewertung: ${wine.noteKirsten || '-'}/10 (Kirsten), ${wine.noteTorsten || '-'}/10 (Torsten)`,
    ...(notizen ? ['', `Notizen: ${notizen}`] : []),
  ].join('\n');
  return share(`Wein-Empfehlung: ${wine.name}`, text);
}

export const shareApp = () =>
  share('Wein-Guide von Kirsten & Torsten', 'Hier ist unser persönlicher Wein-Guide!', window.location.origin + window.location.pathname);
