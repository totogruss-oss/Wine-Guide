import { useEffect } from 'react';

/** Färbt die Statusleiste des Handys passend zur Seite und stellt sie danach zurück. */
export function useThemeColor(color?: string) {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta || !color) return;
    const previous = meta.content;
    meta.content = color;
    return () => { meta.content = previous; };
  }, [color]);
}
