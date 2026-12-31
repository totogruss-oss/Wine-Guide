import { useEffect, useLayoutEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Wine } from '../db';
import { Link, useNavigationType } from 'react-router-dom';
import { Search, Star, LayoutGrid, List, Sparkles, X, Bot, Plus } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { WineImage } from '../components/WineImage';
import { formatPreis, kaufdatumSortKey, rebsortenText } from '../lib/wineFields';
import { wineTone } from '../lib/wineTone';
import { getGemini, MODELS } from '../lib/ai';
import { cn } from '../lib/utils';
import ReactMarkdown from 'react-markdown';

type Sortierung = 'eingetragen' | 'note' | 'kauf-neu' | 'kauf-alt';
type ViewMode = 'grid' | 'list';

const FARBEN = ['Rot', 'Weiß', 'Rosé', 'Orange'];

/** Auswahl und Scrollposition bleiben erhalten, wenn man von einem Wein zurückkommt. */
const merker = {
  farbe: null as string | null,
  nurGute: false,
  search: '',
  sort: 'eingetragen' as Sortierung,
  viewMode: 'grid' as ViewMode,
  scrollY: 0,
};

const besteNote = (w: Wine) => Math.max(w.noteKirsten || 0, w.noteTorsten || 0);
const notenSumme = (w: Wine) => (w.noteKirsten || 0) + (w.noteTorsten || 0);

export default function WineList() {
  const navigationType = useNavigationType();
  const [farbe, setFarbe] = useState(merker.farbe);
  const [nurGute, setNurGute] = useState(merker.nurGute);
  const [search, setSearch] = useState(merker.search);
  const [sort, setSort] = useState<Sortierung>(merker.sort);
  const [viewMode, setViewMode] = useState<ViewMode>(merker.viewMode);

  const [showAnalysis, setShowAnalysis] = useState(false);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const alle = useLiveQuery(() => db.wines.orderBy('createdAt').reverse().toArray());

  const suchtext = search.trim().toLowerCase();
  const wines = alle?.filter(w =>
    (!farbe || w.farbe === farbe) &&
    (!nurGute || besteNote(w) > 7) &&
    (!suchtext || [w.name, rebsortenText(w), w.land, w.anbaugebiet, w.winzer].some(t => t?.toLowerCase().includes(suchtext)))
  );
  if (sort === 'note') wines?.sort((a, b) => besteNote(b) - besteNote(a) || notenSumme(b) - notenSumme(a));
  if (sort === 'kauf-neu') wines?.sort((a, b) => kaufdatumSortKey(b.kaufdatum) - kaufdatumSortKey(a.kaufdatum));
  if (sort === 'kauf-alt') wines?.sort((a, b) => kaufdatumSortKey(a.kaufdatum) - kaufdatumSortKey(b.kaufdatum));

  const gefiltert = !!(farbe || nurGute || suchtext);
  const filterZuruecksetzen = () => { setFarbe(null); setNurGute(false); setSearch(''); };

  useEffect(() => {
    Object.assign(merker, { farbe, nurGute, search, sort, viewMode });
  }, [farbe, nurGute, search, sort, viewMode]);

  const geladen = !!alle;
  useLayoutEffect(() => {
    if (!geladen) return;
    if (navigationType === 'POP') window.scrollTo(0, merker.scrollY);
    const merken = () => { merker.scrollY = window.scrollY; };
    window.addEventListener('scroll', merken, { passive: true });
    return () => window.removeEventListener('scroll', merken);
  }, [geladen, navigationType]);

  const generateAnalysis = async () => {
    if (!wines || wines.length === 0) return;
    
    setShowAnalysis(true);
    setAnalysisLoading(true);
    setAnalysisError(null);
    
    try {
      const ai = getGemini();
      
      const wineData = wines.map(w => {
        return `- ${w.name} (${w.jahrgang || 'k.A.'}): ${w.farbe}, ${w.land}, ${w.anbaugebiet}. Rebsorte(n): ${rebsortenText(w) || 'k.A.'}. Note Kirsten: ${w.noteKirsten}, Note Torsten: ${w.noteTorsten}. Preis: ${w.preis}€.`;
      }).join('\n');

      const prompt = `Du bist ein erfahrener Sommelier. Analysiere den folgenden Weinkeller und erstelle eine übersichtliche Zusammenfassung.
Hebe Trends hervor (z.B. bevorzugte Länder, Rebsorten, Farben), identifiziere die beliebtesten Weine (basierend auf den Noten von Kirsten und Torsten) und gib vielleicht 1-2 kurze Empfehlungen, was in der Sammlung noch fehlen könnte oder was man als nächstes probieren sollte.
Formatiere die Antwort ansprechend mit Markdown (Überschriften, Aufzählungen).

Hier ist der Inhalt des Weinkellers:
${wineData}`;

      const response = await ai.models.generateContent({
        model: MODELS.text,
        contents: prompt,
      });

      setAnalysisResult(response.text || 'Keine Analyse generiert.');
    } catch (err: any) {
      console.error("Analysis error:", err);
      setAnalysisError(err.message || 'Fehler bei der Generierung der Analyse.');
    } finally {
      setAnalysisLoading(false);
    }
  };

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="font-label text-4xl font-semibold leading-none">Unsere Weine</h1>
        {!!alle?.length && (
          <span className="text-sm text-muted tabular-nums" role="status">
            {gefiltert ? `${wines?.length} von ${alle.length}` : `${alle.length} ${alle.length === 1 ? 'Wein' : 'Weine'}`}
          </span>
        )}
      </div>

      {alle?.length === 0 && (
        <div className="mt-6 rounded-lg bg-brand-soft px-6 py-12 text-center">
          <p className="font-label text-3xl leading-tight">Noch keine Weine</p>
          <p className="mt-2 text-muted max-w-[32ch] mx-auto">Fotografiert ein Etikett, vergebt eure Noten, und der erste Wein steht hier.</p>
          <Link to="/new" className="mt-6 inline-flex items-center gap-2 h-12 px-6 rounded-full bg-brand text-white font-semibold hover:bg-brand-deep transition-colors">
            <Plus className="w-5 h-5" /> Ersten Wein eintragen
          </Link>
        </div>
      )}

      {!!alle?.length && (
        <>
          <div className="mt-4 space-y-2.5 lg:max-w-3xl">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted pointer-events-none" />
              <input
                type="search"
                aria-label="Weine durchsuchen"
                placeholder="Name, Rebsorte, Land …"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full h-12 pl-11 pr-3 bg-field rounded-lg text-base"
              />
            </div>

            <div className="grid grid-cols-4 gap-1.5 min-[360px]:gap-2" role="group" aria-label="Nach Farbe filtern">
              {FARBEN.map(f => {
                const aktiv = farbe === f;
                const tone = wineTone(f);
                return (
                  <button
                    key={f}
                    onClick={() => setFarbe(aktiv ? null : f)}
                    aria-pressed={aktiv}
                    className={cn('h-11 rounded-full flex items-center justify-center gap-1 min-[360px]:gap-1.5 text-[13px] min-[360px]:text-sm font-medium border transition-colors', aktiv ? 'border-transparent' : 'border-line hover:border-line-strong')}
                    style={aktiv ? { background: tone.bg, color: tone.fg } : undefined}
                  >
                    {!aktiv && <span className="w-2.5 h-2.5 min-[360px]:w-3 min-[360px]:h-3 rounded-full" style={{ background: tone.bg }} />}
                    {f}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setNurGute(!nurGute)}
                aria-pressed={nurGute}
                className={cn('h-11 px-3.5 rounded-full flex items-center gap-1.5 text-sm font-medium border transition-colors whitespace-nowrap', nurGute ? 'bg-brand text-white border-brand' : 'border-line hover:border-line-strong')}
              >
                <Star className={cn('w-4 h-4', nurGute && 'fill-current')} /> Note ab 8
              </button>
              <select
                aria-label="Sortierung"
                value={sort}
                onChange={e => setSort(e.target.value as Sortierung)}
                className="h-11 min-w-0 flex-1 sm:flex-none px-3 rounded-full border border-line hover:border-line-strong bg-white text-sm font-medium"
              >
                <option value="eingetragen">Neueste zuerst</option>
                <option value="note">Beste Note zuerst</option>
                <option value="kauf-neu">Zuletzt gekauft</option>
                <option value="kauf-alt">Zuerst gekauft</option>
              </select>
              <button
                onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
                aria-label={viewMode === 'grid' ? 'Als Liste anzeigen' : 'Als Kacheln anzeigen'}
                className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center border border-line hover:border-line-strong transition-colors"
              >
                {viewMode === 'grid' ? <List className="w-5 h-5" /> : <LayoutGrid className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {wines?.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-label text-2xl">Kein Wein passt zu dieser Auswahl</p>
              <button onClick={filterZuruecksetzen} className="mt-4 h-11 px-5 rounded-full bg-brand text-white font-semibold hover:bg-brand-deep transition-colors">
                Alle Weine zeigen
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <ul className="mt-6 grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-3 gap-y-7 md:gap-x-6 md:gap-y-10">
              {wines?.map(wine => (
                <li key={wine.id}>
                  <Link to={`/wein/${wine.id}`} className="group block rounded-md">
                    <div className="aspect-[4/5] rounded-md overflow-hidden" style={{ background: wineTone(wine.farbe).bg }}>
                      <WineImage wine={wine} size="kachel" className="w-full h-full transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
                    </div>
                    <h2 className="mt-2.5 font-label text-[1.375rem] font-semibold leading-[1.1] pb-[0.15em] line-clamp-2 break-words">{wine.name}</h2>
                    <Herkunft wine={wine} />
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <Noten wine={wine} />
                      {!!wine.preis && <span className="text-sm text-muted tabular-nums whitespace-nowrap">{formatPreis(wine.preis)}</span>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="mt-4 lg:max-w-3xl divide-y divide-line">
              {wines?.map(wine => (
                <li key={wine.id}>
                  <Link to={`/wein/${wine.id}`} className="flex items-center gap-4 py-3 rounded-md hover:bg-field transition-colors">
                    <WineImage wine={wine} size="klein" className="w-16 h-20 rounded shrink-0" />
                    <div className="min-w-0 flex-1">
                      <h2 className="font-label text-[1.375rem] font-semibold leading-[1.1] pb-[0.15em] line-clamp-2 break-words">{wine.name}</h2>
                      <Herkunft wine={wine} />
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <Noten wine={wine} />
                        {!!wine.preis && <span className="text-sm text-muted tabular-nums whitespace-nowrap">{formatPreis(wine.preis)}</span>}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {!!wines?.length && (
            <button
              onClick={generateAnalysis}
              className="mt-10 w-full sm:w-auto h-12 px-6 rounded-full border border-line-strong text-brand font-semibold flex items-center justify-center gap-2 hover:bg-brand-soft transition-colors"
            >
              <Sparkles className="w-5 h-5" /> Keller-Analyse starten
            </button>
          )}
        </>
      )}

      <AnimatePresence>
        {showAnalysis && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50"
            onClick={() => setShowAnalysis(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex justify-between items-center p-4 border-b border-line bg-field">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-brand" />
                  KI-Keller-Analyse
                </h2>
                <button onClick={() => setShowAnalysis(false)} className="p-1 hover:bg-field-strong rounded-md transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div className="p-6 overflow-y-auto flex-1">
                {analysisLoading ? (
                  <div className="flex flex-col items-center justify-center py-12 space-y-4">
                    <div className="w-12 h-12 rounded-full bg-brand-soft flex items-center justify-center animate-pulse">
                      <Bot className="w-6 h-6 text-brand" />
                    </div>
                    <p className="text-muted font-medium">Dein Weinkeller wird analysiert...</p>
                    <div className="flex gap-1">
                      <div className="w-2 h-2 bg-brand rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                      <div className="w-2 h-2 bg-brand rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                      <div className="w-2 h-2 bg-brand rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                ) : analysisError ? (
                  <div className="text-red-600 bg-red-50 p-4 rounded-lg">
                    <p className="font-medium">Fehler bei der Analyse:</p>
                    <p className="text-sm mt-1">{analysisError}</p>
                  </div>
                ) : (
                  <div>
                    <div className="markdown-body">
                      <ReactMarkdown>{analysisResult || ''}</ReactMarkdown>
                    </div>
                  </div>
                )}
              </div>
              
              {!analysisLoading && !analysisError && (
                <div className="p-4 border-t border-line bg-field flex justify-end">
                  <button
                    onClick={generateAnalysis}
                    className="px-4 py-2 bg-white border border-line rounded-md text-sm font-medium hover:bg-field-strong transition-colors"
                  >
                    Neu analysieren
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Herkunft({ wine }: { wine: Wine }) {
  const text = [wine.jahrgang, wine.anbaugebiet || wine.land].filter(Boolean).join(' · ');
  return text ? <p className="text-sm text-muted truncate">{text}</p> : null;
}

/** Beide Noten kurz: „K 9  T 8“ */
function Noten({ wine }: { wine: Wine }) {
  if (!wine.noteKirsten && !wine.noteTorsten) return <span className="text-sm text-muted">Ohne Note</span>;
  return (
    <span className="flex gap-3 text-sm tabular-nums">
      {([['Kirsten', wine.noteKirsten], ['Torsten', wine.noteTorsten]] as const).map(([name, note]) => (
        <span key={name} aria-label={`${name}: ${note ? `${note} von 10` : 'keine Note'}`}>
          <span aria-hidden className="text-muted">{name.charAt(0)}</span>{' '}
          <span aria-hidden className="font-bold">{note || '–'}</span>
        </span>
      ))}
    </span>
  );
}
