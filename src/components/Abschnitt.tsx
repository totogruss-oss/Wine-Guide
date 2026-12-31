import type { ReactNode } from 'react';

/** Ein Abschnitt der Einstellungen: Überschrift, ein Satz Erklärung, Inhalt */
export function Abschnitt({ titel, text, children }: { titel: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <section className="border-t border-line pt-6 space-y-4">
      <div>
        <h2 className="font-label text-3xl font-semibold leading-none">{titel}</h2>
        {text && <p className="mt-2 text-muted">{text}</p>}
      </div>
      {children}
    </section>
  );
}

export const KNOPF = 'min-h-12 px-5 rounded-full font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60';
export const KNOPF_HAUPT = `${KNOPF} bg-brand text-white hover:bg-brand-deep`;
export const KNOPF_NEBEN = `${KNOPF} border border-line-strong bg-white hover:bg-field`;
