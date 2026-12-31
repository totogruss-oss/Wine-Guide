import { useSyncExternalStore } from 'react';

/** Kurze Meldung am unteren Rand, z. B. „Gespeichert“ – auf Wunsch mit einem Knopf („Rückgängig“). */
export interface Toast {
  id: number;
  text: string;
  fehler?: boolean;
  aktion?: { label: string; onClick: () => void };
}

let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const set = (toast: Toast | null) => {
  current = toast;
  listeners.forEach(l => l());
};

export function hideToast() {
  clearTimeout(timer);
  set(null);
}

export function showToast(text: string, aktion?: Toast['aktion']) {
  clearTimeout(timer);
  set({ id: Date.now(), text, aktion });
  // Mit Knopf länger stehen lassen, damit genug Zeit zum Antippen bleibt
  timer = setTimeout(() => set(null), aktion ? 10_000 : 4_000);
}

export function showFehler(text: string) {
  clearTimeout(timer);
  set({ id: Date.now(), text, fehler: true });
  timer = setTimeout(() => set(null), 8_000);
}

export const useToast = () =>
  useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current
  );
