/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useLayoutEffect, ErrorInfo, ReactNode } from 'react';
import { HashRouter, Routes, Route, Link, useLocation, useNavigationType } from 'react-router-dom';
import { PlusCircle, Sparkles, Settings as SettingsIcon, AlertTriangle, Wine, Share } from 'lucide-react';
import { cn } from './lib/utils';
import { db } from './db';
import { startSync } from './lib/sync';
import { SyncIndicator } from './components/SyncIndicator';
import { useLiveQuery } from 'dexie-react-hooks';
import WineList from './pages/WineList';
import WineForm from './pages/WineForm';
import AISearch from './pages/AISearch';
import Settings from './pages/Settings';
import WineDetail from './pages/WineDetail';
import { ToastArea } from './components/ToastArea';
import { shareApp } from './lib/share';
import { wineTone } from './lib/wineTone';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-field p-4">
          <div className="bg-white p-8 rounded-lg shadow-sm border border-line max-w-md w-full text-center space-y-4">
            <AlertTriangle className="w-12 h-12 text-red-500 mx-auto" />
            <h1 className="text-xl font-bold text-ink">Da ist etwas schiefgegangen</h1>
            <p className="text-muted">Eure Weine sind sicher gespeichert. Meist hilft es, die App neu zu laden.</p>
            <button
              onClick={() => window.location.reload()}
              className="bg-brand text-white h-12 px-6 rounded-full font-semibold hover:bg-brand-deep transition-colors"
            >
              App neu laden
            </button>
            <details className="text-sm text-muted text-left">
              <summary className="py-2">Technische Meldung</summary>
              <p className="break-words">{this.state.error?.message || String(this.state.error)}</p>
            </details>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

const NAV_ITEMS = [
  { path: '/', icon: Wine, label: 'Weine' },
  { path: '/new', icon: PlusCircle, label: 'Neuer Wein' },
  { path: '/ai', icon: Sparkles, label: 'Sommelier' },
  { path: '/settings', icon: SettingsIcon, label: 'Einstellungen' },
];

/** Neue Seiten beginnen oben. Beim Zurückgehen stellt die Weinliste ihre Position selbst wieder her. */
function ScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  useLayoutEffect(() => {
    if (pathname !== '/' || navigationType !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navigationType]);
  return null;
}

function Layout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const recentWines = useLiveQuery(() => db.wines.orderBy('id').reverse().limit(4).toArray());

  // Weinseite und Formular haben eine eigene Kopfzeile
  const eigeneKopfzeile = /^\/(wein|edit|new)(\/|$)/.test(pathname);
  // Beim Eintragen steht unten „Weiter“ bzw. „Speichern“ statt des Menüs
  const istFormular = /^\/(edit|new)(\/|$)/.test(pathname);
  const isActive = (path: string) => (path === '/' ? pathname === '/' || pathname.startsWith('/wein/') : pathname === path);

  return (
    <div className="min-h-dvh bg-white text-ink font-sans md:pl-64 flex flex-col">
      {/* Seitenleiste (Tablet und Computer) */}
      <aside className="hidden md:flex flex-col w-64 fixed inset-y-0 left-0 bg-brand text-white px-3 py-6 overflow-y-auto">
        <Link to="/" className="px-3 mb-8 rounded-md focus-visible:outline-white">
          <span className="block font-label text-4xl font-semibold leading-none">Wein-Guide</span>
          <span className="block mt-1.5 text-sm text-white/80">von Kirsten & Torsten</span>
        </Link>

        <nav className="flex flex-col gap-1 mb-8" aria-label="Hauptmenü">
          {NAV_ITEMS.map(item => (
            <Link
              key={item.path}
              to={item.path}
              aria-current={isActive(item.path) ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 px-3 h-11 rounded-md font-medium transition-colors focus-visible:outline-white',
                isActive(item.path) ? 'bg-white text-brand' : 'hover:bg-white/10'
              )}
            >
              <item.icon className="w-5 h-5" />
              {item.label}
            </Link>
          ))}
        </nav>

        {!!recentWines?.length && (
          <div className="mb-8">
            <h2 className="px-3 mb-1 text-sm text-white/80">Kürzlich hinzugefügt</h2>
            {recentWines.map(wine => (
              <Link
                key={wine.id}
                to={`/wein/${wine.id}`}
                className={cn(
                  'flex items-center gap-3 px-3 h-10 rounded-md transition-colors focus-visible:outline-white',
                  pathname === `/wein/${wine.id}` ? 'bg-white/15' : 'hover:bg-white/10'
                )}
              >
                <span className="w-3 h-3 rounded-full shrink-0 border border-white/50" style={{ background: wineTone(wine.farbe).bg }} />
                <span className="truncate">{wine.name}</span>
              </Link>
            ))}
          </div>
        )}

        <div className="mt-auto px-3 flex flex-col items-start gap-3">
          <SyncIndicator />
          <button onClick={() => void shareApp()} className="flex items-center gap-2 h-11 text-sm hover:underline focus-visible:outline-white">
            <Share className="w-4 h-4" /> App teilen
          </button>
        </div>
      </aside>

      {/* Kopfzeile (Handy) */}
      {!eigeneKopfzeile && (
        <header className="md:hidden bg-brand text-white px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="block font-label text-[1.75rem] font-semibold leading-none">Wein-Guide</span>
            <span className="block mt-1 text-[13px] leading-none text-white/80">von Kirsten & Torsten</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <SyncIndicator />
            <button onClick={() => void shareApp()} aria-label="App teilen" className="w-11 h-11 -mr-2 flex items-center justify-center rounded-full hover:bg-white/10 focus-visible:outline-white">
              <Share className="w-5 h-5" />
            </button>
          </div>
        </header>
      )}

      <main className="flex-1 w-full flex flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        {pathname.startsWith('/wein/') ? children : (
          <div className={cn('max-w-6xl mx-auto px-4 md:px-8 w-full pb-10 flex-1', !eigeneKopfzeile && 'pt-5 md:pt-8')}>
            {children}
          </div>
        )}
      </main>

      {/* Menü unten (Handy) */}
      {!istFormular && <nav aria-label="Hauptmenü" className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-line grid grid-cols-4 h-16 z-50 box-content pb-[env(safe-area-inset-bottom)]">
        {NAV_ITEMS.map(item => (
          <Link
            key={item.path}
            to={item.path}
            aria-current={isActive(item.path) ? 'page' : undefined}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 text-xs font-medium',
              isActive(item.path) ? 'text-brand' : 'text-muted'
            )}
          >
            <span className={cn('px-4 py-1 rounded-full transition-colors', isActive(item.path) && 'bg-brand text-white')}>
              <item.icon className="w-5 h-5" />
            </span>
            {item.label}
          </Link>
        ))}
      </nav>}

      <ToastArea />
    </div>
  );
}

export default function App() {
  useEffect(() => {
    startSync();
    // Browser bitten, die lokale Datenbank nicht automatisch zu löschen
    navigator.storage?.persist?.().catch(() => {});
  }, []);

  return (
    <HashRouter>
      <ErrorBoundary>
        <ScrollToTop />
        <Layout>
          <Routes>
            <Route path="/" element={<WineList />} />
            <Route path="/wein/:id" element={<WineDetail />} />
            <Route path="/new" element={<WineForm />} />
            <Route path="/edit/:id" element={<WineForm />} />
            <Route path="/ai" element={<AISearch />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
        </Layout>
      </ErrorBoundary>
    </HashRouter>
  );
}
