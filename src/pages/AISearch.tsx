import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import ReactMarkdown from 'react-markdown';
import { AlertTriangle, ArrowUp, Loader2 } from 'lucide-react';
import { db } from '../db';
import { getApiKey, getGemini, kiFehlertext, MODELS } from '../lib/ai';
import { rebsortenText } from '../lib/wineFields';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

/** Das Gespräch bleibt erhalten, wenn man zwischendurch einen Wein nachschlägt. */
let gespraech: Message[] = [];

export default function AISearch() {
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<Message[]>(gespraech);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const frageRef = useRef<HTMLParagraphElement>(null);
  const letzteFrage = messages.map(m => m.role).lastIndexOf('user');
  const hatZugang = !!getApiKey();

  const lieblingswein = useLiveQuery(async () => {
    const wines = await db.wines.toArray();
    const summe = (w: { noteKirsten?: number; noteTorsten?: number }) => (w.noteKirsten || 0) + (w.noteTorsten || 0);
    const bester = wines.sort((a, b) => summe(b) - summe(a))[0];
    return bester && summe(bester) > 0 ? bester.name : undefined;
  });

  const vorschlaege = [
    'Was passt zu Pasta mit Tomatensoße?',
    'Welcher unserer Weine passt zu Fisch?',
    lieblingswein ? `Was koche ich zu „${lieblingswein}“?` : 'Was koche ich zu einem kräftigen Rotwein?',
    'Welchen Wein sollten wir als Nächstes probieren?',
  ];

  useEffect(() => {
    gespraech = messages;
    // Zur letzten Frage springen, damit man die Antwort von oben liest
    frageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [messages]);

  /** Beantwortet die letzte Frage in `verlauf`. */
  const antworten = async (verlauf: Message[]) => {
    setIsLoading(true);
    setError(null);
    try {
      const wines = await db.wines.toArray();
      const wineContext = wines.map(w => {
        return `- ${w.name} (${w.jahrgang || 'k.A.'}): ${w.farbe}, ${w.geschmacksnote}. Rebsorte(n): ${rebsortenText(w) || 'k.A.'}. Geruch: ${w.geruch?.join(', ')}. Geschmack: ${w.geschmack?.join(', ')}. Note Kirsten: ${w.noteKirsten}, Note Torsten: ${w.noteTorsten}. Besonderheiten: ${w.besonderheiten}.`;
      }).join('\n');

      const systemPrompt = `Du bist ein hilfreicher Wein-Sommelier. Du hast Zugriff auf die private Wein-Datenbank des Nutzers. 
Basierend auf der folgenden Liste von Weinen, beantworte die Fragen des Nutzers und gib Empfehlungen.
Wenn du konkrete Essensempfehlungen oder Weinbegleitungen vorschlägst, beziehe dich explizit auf die Charakteristika des Weins (z.B. Rebsorte, Farbe, Geschmacksnoten, Geruch und besondere Eigenschaften).
Wenn ein Wein aus der Datenbank gut passt, nenne seinen Namen und erkläre kurz, warum (basierend auf den Noten, Geschmack, etc.). Erkläre insbesondere, warum er gut zu bestimmten Speisen passt.
Sprich die beiden mit „ihr“ an, nie mit „Sie“. Beginne ohne Begrüßung direkt mit der Empfehlung, danach die Begründung. Schreib einfach und kurz (höchstens 150 Wörter), ohne Emojis, und sag „eure Weine“ statt „Datenbank“.
Formatiere übersichtlich (z.B. mit Aufzählungen).

Hier ist die Wein-Datenbank:
${wineContext || 'Die Datenbank ist noch leer.'}`;

      const chat = verlauf.map(m => `${m.role === 'user' ? 'Nutzer' : 'Assistent'}: ${m.content}`).join('\n\n');
      const response = await getGemini().models.generateContent({
        model: MODELS.text,
        contents: `${systemPrompt}\n\nBisheriger Chatverlauf:\n${chat}\nAssistent:`,
      });
      const neu: Message[] = [...verlauf, { role: 'assistant', content: response.text || 'Dazu fällt mir gerade nichts ein. Frag mich gern anders.' }];
      gespraech = neu; // auch dann behalten, wenn die Seite inzwischen verlassen wurde
      setMessages(neu);
    } catch (err) {
      console.error('Sommelier:', err);
      setError(kiFehlertext(err));
    } finally {
      setIsLoading(false);
    }
  };

  const fragen = (text: string) => {
    const frage = text.trim();
    if (!frage || isLoading) return;
    const verlauf: Message[] = [...messages, { role: 'user', content: frage }];
    setMessages(verlauf);
    setQuery('');
    void antworten(verlauf);
  };

  if (!hatZugang) {
    return (
      <div className="max-w-2xl mx-auto">
        <h1 className="font-label text-4xl font-semibold leading-none">Frag den Sommelier</h1>
        <p className="mt-3 text-lg leading-snug">
          Er kennt eure Weine und eure Noten und sagt euch, was zum Essen passt.
        </p>
        <div className="mt-6 rounded-lg bg-brand-soft p-6">
          <p className="font-semibold text-lg">Vorher einmal den KI-Zugang einrichten</p>
          <p className="mt-1">Kostenlos, mit einem Google-Konto. Die Einstellungen führen dich Schritt für Schritt hin.</p>
          <Link to="/settings" className="mt-5 h-12 px-6 rounded-full bg-brand text-white font-semibold inline-flex items-center hover:bg-brand-deep transition-colors">
            Jetzt einrichten
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto pb-24">
      <div className="flex items-end justify-between gap-3">
        <h1 className="font-label text-4xl font-semibold leading-none">Frag den Sommelier</h1>
        {messages.length > 0 && !isLoading && (
          <button onClick={() => { setMessages([]); setError(null); }} className="h-11 -mb-2.5 shrink-0 text-sm text-muted underline underline-offset-4">Neu beginnen</button>
        )}
      </div>

      {messages.length === 0 && (
        <>
          <p className="mt-3 text-lg leading-snug">Er kennt eure Weine und eure Noten. Tippt eine Frage an oder schreibt eine eigene.</p>
          <ul className="mt-6 space-y-2.5">
            {vorschlaege.map(v => (
              <li key={v}>
                <button onClick={() => fragen(v)} className="w-full min-h-14 px-5 py-3 rounded-lg bg-brand-soft text-brand-deep text-left text-lg font-medium leading-snug hover:bg-line transition-colors">
                  {v}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-6 space-y-6" aria-live="polite">
        {messages.map((msg, i) => msg.role === 'user' ? (
          <p key={i} ref={i === letzteFrage ? frageRef : undefined} className="scroll-mt-24 ml-auto w-fit max-w-[85%] rounded-lg bg-brand text-white px-4 py-2.5 break-words">{msg.content}</p>
        ) : (
          <div key={i} className="markdown-body leading-relaxed break-words">
            <ReactMarkdown>{msg.content}</ReactMarkdown>
          </div>
        ))}
        {isLoading && (
          <p className="flex items-center gap-3 text-muted"><Loader2 className="w-5 h-5 animate-spin" /> Der Sommelier überlegt …</p>
        )}
        {error && (
          <div role="alert" className="rounded-lg bg-amber-100 text-amber-950 px-4 py-3 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0" />
            <div>
              <p>{error}</p>
              <button onClick={() => void antworten(messages)} className="min-h-11 font-semibold underline underline-offset-4">Noch einmal versuchen</button>
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={e => { e.preventDefault(); fragen(query); }}
        className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-0 md:left-64 z-30 bg-white border-t border-line px-4 py-3"
      >
        <div className="max-w-2xl mx-auto flex gap-2">
          <input
            type="text"
            aria-label="Deine Frage"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Eigene Frage …"
            enterKeyHint="send"
            className="flex-1 min-w-0 h-12 px-4 bg-field border border-transparent focus:border-brand focus:bg-white rounded-full text-base outline-none"
          />
          <button type="submit" aria-label="Frage senden" disabled={isLoading || !query.trim()} className="w-12 h-12 shrink-0 rounded-full bg-brand text-white flex items-center justify-center hover:bg-brand-deep transition-colors disabled:opacity-50">
            <ArrowUp className="w-6 h-6" />
          </button>
        </div>
      </form>
    </div>
  );
}
