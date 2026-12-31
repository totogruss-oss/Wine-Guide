import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { hideToast, useToast } from '../lib/toast';

export function ToastArea() {
  const toast = useToast();
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:left-72 md:right-8 md:bottom-8 z-[60] flex justify-center pointer-events-none"
    >
      {toast && (
        <div key={toast.id} className="toast-einblenden pointer-events-auto w-full max-w-md min-h-14 pl-4 pr-1.5 py-1.5 rounded-lg bg-ink text-white shadow-lg flex items-center gap-3">
          {toast.fehler ? <AlertTriangle className="w-5 h-5 shrink-0" /> : !toast.aktion && <CheckCircle2 className="w-5 h-5 shrink-0" />}
          <span className="flex-1 min-w-0 line-clamp-3 break-words">{toast.text}</span>
          {toast.aktion && (
            <button
              onClick={() => { toast.aktion!.onClick(); hideToast(); }}
              className="h-11 px-4 rounded-md bg-white text-ink font-semibold shrink-0 focus-visible:outline-white"
            >
              {toast.aktion.label}
            </button>
          )}
          <button onClick={hideToast} aria-label="Meldung schließen" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-md hover:bg-white/10 focus-visible:outline-white">
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
}
