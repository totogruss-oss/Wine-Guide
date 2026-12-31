import React, { useState, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db, type Wine } from '../db';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArrowLeft, Camera, Check, CheckCircle2, ChevronDown, Images, Loader2, MapPin, Mic, ScanText, Sparkles, Square, Trash2, X } from 'lucide-react';
import { PREDEFINED_REBSORTEN, PREDEFINED_ANBAUGEBIETE, PREDEFINED_LAENDER, PREDEFINED_GESCHMACK, PREDEFINED_GERUCH } from '../data/wineData';
import { AutocompleteInput } from '../components/AutocompleteInput';
import { RebsortenInput } from '../components/RebsortenInput';
import { KaufdatumInput } from '../components/KaufdatumInput';
import { getRebsorten, normalizeWine, rebsortenText } from '../lib/wineFields';
import { BegriffWahl, BESCHRIFTUNG, BewertungsFeld, EinfachWahl, FarbWahl, TextFeld } from '../components/FormFields';
import { showFehler, showToast } from '../lib/toast';
import { cn } from '../lib/utils';
import { Type } from '@google/genai';
import { getApiKey, getGemini, MODELS, MissingApiKeyError } from '../lib/ai';
import { fillEmptyFields, scanLabel, SCAN_FELDER } from '../lib/labelScan';
import { formatKaufdatum, formatPreis } from '../lib/wineFields';
import { saveWine as persistWine, deleteWine as removeWine, restoreWine } from '../lib/wineRepo';
import { compressImage } from '../lib/image';
import { useGoBack } from '../hooks/useGoBack';
import { useThemeColor } from '../hooks/useThemeColor';

const GESCHMACKSNOTEN = ['Trocken', 'Halbtrocken', 'Feinherb', 'Lieblich', 'Süß'];
const SCHRITTE = ['Foto', 'Angaben', 'Noten'];

/**
 * Neues Formular pro Wein: Ohne den key würde React beim Wechsel von
 * „Bearbeiten“ zu „Neu“ das alte Formular samt Inhalt weiterverwenden –
 * Speichern hätte dann den bearbeiteten Wein überschrieben.
 */
export default function WineFormRoute() {
  const { id } = useParams();
  return <WineForm key={id ?? 'neu'} id={id} />;
}

function WineForm({ id }: { id?: string }) {
  const navigate = useNavigate();
  useThemeColor('#ffffff');
  const goBack = useGoBack(id ? `/wein/${id}` : '/');
  const [searchParams] = useSearchParams();
  /** Neuer Wein: Schritt 1–3. Steht in der Adresse, damit „Zurück“ am Handy einen Schritt zurückgeht. */
  const schritt = id ? 0 : Math.min(3, Math.max(1, Number(searchParams.get('schritt')) || 1));
  const startIdx = useRef<number>(window.history.state?.idx ?? 0);
  const goSchritt = (n: number) => {
    // Erledigte Hinweise nicht in den nächsten Schritt mitnehmen
    setScan(prev => (prev.state === 'error' || n === 3 && prev.state === 'done' ? { state: 'idle', message: '' } : prev));
    setVoiceError(null);
    navigate(`/new?schritt=${n}`);
  };
  useEffect(() => {
    // Nach einem Neuladen mitten im Ablauf sind die Eingaben weg: vorne beginnen
    if (schritt > 1) navigate('/new', { replace: true });
  }, []);
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [schritt]);
  const [nameFehlt, setNameFehlt] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [wine, setWine] = useState<Partial<Wine>>({
    name: '',
    geruch: [],
    geschmack: [],
    kaufdatum: new Date().toISOString().split('T')[0],
  });
  /** Stand beim Öffnen – um zu erkennen, ob beim Abbrechen etwas verloren ginge */
  const startStand = useRef(JSON.stringify(wine));
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isProcessingVoice, setIsProcessingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [scan, setScan] = useState<{ state: 'idle' | 'scanning' | 'done' | 'error'; message: string }>({ state: 'idle', message: '' });
  const [detailsOpen, setDetailsOpen] = useState(!!id);
  /** Foto der Rückseite: nur zum Auslesen, wird nicht gespeichert */
  const [backPreview, setBackPreview] = useState<string | null>(null);
  /** Hochaufgelöste Fassungen der Fotos – nur für den Scan, werden nicht gespeichert */
  const scanFrontRef = useRef<string | null>(null);
  const scanBackRef = useRef<string | null>(null);
  /** Für welche Seite das nächste Foto gedacht ist */
  const photoSideRef = useRef<'front' | 'back'>('front');
  const nameRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = nameRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 1}px`;
  }, [wine.name, schritt]);
  const wineRef = useRef(wine);
  useEffect(() => { wineRef.current = wine; }, [wine]);
  const imagePreviewRef = useRef(imagePreview);
  useEffect(() => { imagePreviewRef.current = imagePreview; }, [imagePreview]);

  const runScan = async () => {
    const bilder = [scanFrontRef.current ?? imagePreviewRef.current, scanBackRef.current].filter((b): b is string => !!b);
    if (!bilder.length) return;
    if (!getApiKey()) {
      setScan({ state: 'error', message: 'Kein KI-Schlüssel hinterlegt – das Etikett wird nicht ausgelesen. Speichern geht trotzdem.' });
      return;
    }
    if (!navigator.onLine) {
      setScan({ state: 'error', message: 'Offline – das Etikett kann gerade nicht ausgelesen werden. Foto und Eingaben bleiben erhalten; Auslesen später über „Etikett auslesen“ nachholen.' });
      return;
    }
    setScan({ state: 'scanning', message: 'Etikett wird gelesen …' });
    try {
      const result = await scanLabel(getGemini(), bilder);
      const { filled } = fillEmptyFields(wineRef.current, result);
      setWine(prev => fillEmptyFields(prev, result).wine);
      setScan(filled.length
        ? { state: 'done', message: filled.length === 1
            ? `${SCAN_FELDER[filled[0]]} vom Etikett übernommen. Bitte kurz prüfen.`
            : `${filled.length} Angaben vom Etikett übernommen. Bitte kurz prüfen.` }
        : { state: 'done', message: 'Etikett gelesen – keine neuen Angaben gefunden. Vorhandene Einträge bleiben unverändert.' });
    } catch (err) {
      console.error('Etikett-Scan fehlgeschlagen:', err);
      setScan({ state: 'error', message: 'Das Etikett konnte nicht ausgelesen werden. Foto und Eingaben bleiben erhalten – Speichern geht trotzdem.' });
    }
  };

  const generateAIImage = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsGeneratingImage(true);
    try {
      const ai = getGemini();
      
      const promptParts = ['A professional, elegant product photography shot of a single wine bottle standing upright against a clean light background.'];
      if (wine.farbe) promptParts.push(`It is a ${wine.farbe} wine.`);
      const sorten = rebsortenText(wine);
      if (sorten) promptParts.push(`The grape variety is ${sorten}.`);
      if (wine.name) promptParts.push(`The wine label has the word "${wine.name}".`);
      promptParts.push('High quality, photorealistic, cinematic studio lighting.');

      const response = await ai.models.generateContent({
        model: MODELS.image,
        contents: {
          parts: [{ text: promptParts.join(' ') }]
        },
        config: {
          imageConfig: { aspectRatio: "3:4" }
        }
      });
      
      let imageUrl = '';
      const parts = response.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData) {
           const mimeType = part.inlineData.mimeType || 'image/jpeg';
           imageUrl = `data:${mimeType};base64,${part.inlineData.data}`;
           break;
        }
      }
      
      if (imageUrl) {
         imageUrl = await compressImage(imageUrl);
         setWine(prev => ({ ...prev, image: imageUrl }));
         setImagePreview(imageUrl);
      } else {
         showFehler('Das Bild konnte nicht erstellt werden. Bitte noch einmal versuchen.');
      }
    } catch (err: any) {
      console.error(err);
      showFehler('Das Bild konnte nicht erstellt werden: ' + err.message);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const pickPhoto = (side: 'front' | 'back', source: 'camera' | 'gallery') => {
    photoSideRef.current = side;
    (source === 'camera' ? cameraInputRef : galleryInputRef).current?.click();
  };
  const removeBack = () => {
    scanBackRef.current = null;
    setBackPreview(null);
  };
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Auto-suggest lists
  const dbRebsorten = useLiveQuery(() => db.wines.orderBy('rebsorten').uniqueKeys()) as string[] | undefined;
  const dbWinzer = useLiveQuery(() => db.wines.orderBy('winzer').uniqueKeys()) as string[] | undefined;
  const dbLaender = useLiveQuery(() => db.wines.orderBy('land').uniqueKeys()) as string[] | undefined;
  const dbAnbaugebiete = useLiveQuery(() => db.wines.orderBy('anbaugebiet').uniqueKeys()) as string[] | undefined;

  const rebsorten = Array.from(new Set([...PREDEFINED_REBSORTEN, ...(dbRebsorten || [])])).filter(Boolean).sort((a, b) => a.localeCompare(b, 'de'));
  
  const laender = Array.from(new Set([...PREDEFINED_LAENDER, ...(dbLaender || [])])).filter(Boolean).sort();
  const anbaugebiete = Array.from(new Set([...PREDEFINED_ANBAUGEBIETE, ...(dbAnbaugebiete || [])])).filter(Boolean).sort();
  const winzerList = (dbWinzer || []).filter(Boolean).sort();

  const weitereSummary = [
    wine.geschmacksnote,
    wine.winzer,
    wine.preis && formatPreis(wine.preis),
    wine.kaufdatum && `Gekauft ${formatKaufdatum(wine.kaufdatum)}`,
    wine.kaufort,
  ].filter(Boolean).join(' · ');

  useEffect(() => {
    if (id) {
      db.wines.get(Number(id)).then(w => {
        if (w) {
          const geladen = normalizeWine(w);
          setWine(geladen);
          startStand.current = JSON.stringify(geladen);
          if (w.image) setImagePreview(w.image);
        }
      });
    }
  }, [id]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // dasselbe Foto erneut wählen können
    if (!file) return;

    const scale = (img: HTMLImageElement, max: number, quality: number) => {
      const factor = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * factor);
      canvas.height = Math.round(img.height * factor);
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', quality);
    };

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        // Gespeichert wird eine kleine Fassung (800 px), ausgelesen eine schärfere (1600 px)
        const dataUrl = scale(img, 800, 0.7);
        if (photoSideRef.current === 'back') {
          scanBackRef.current = scale(img, 1600, 0.85);
          setBackPreview(dataUrl);
        } else {
          scanFrontRef.current = scale(img, 1600, 0.85);
          imagePreviewRef.current = dataUrl;
          setImagePreview(dataUrl);
          setWine(prev => ({ ...prev, image: dataUrl }));
        }
        void runScan();
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      showFehler('Dieser Browser kann den Standort nicht bestimmen.');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setWine({
          ...wine,
          locationCoords: {
            lat: position.coords.latitude,
            lng: position.coords.longitude
          }
        });
        setIsLocating(false);
      },
      (error) => {
        console.error(error);
        showFehler('Der Standort war nicht abrufbar. Ist er für die App erlaubt?');
        setIsLocating(false);
      }
    );
  };

  const handleVoiceInput = async () => {
    setVoiceError(null);
    if (isListening) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstart = () => {
        setIsListening(true);
      };

      mediaRecorder.onstop = async () => {
        setIsListening(false);
        setIsProcessingVoice(true);
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64AudioMessage = reader.result as string;
          const base64Data = base64AudioMessage.split(',')[1];
          const mimeType = audioBlob.type || 'audio/webm';

          try {
            const ai = getGemini();
            const response = await ai.models.generateContent({
              model: MODELS.text,
              contents: {
                parts: [
                  {
                    inlineData: {
                      data: base64Data,
                      mimeType: mimeType
                    }
                  },
                  {
                    text: `Extrahiere die folgenden Weindaten aus dieser Audioaufnahme und gib sie als JSON zurück.
Mögliche Felder (alle optional):
- name (String)
- farbe (String: "Weiß", "Rot", "Rosé" oder "Orange")
- geschmacksnote (String: "Trocken", "Halbtrocken", "Feinherb", "Lieblich" oder "Süß")
- land (String)
- anbaugebiet (String)
- rebsorten (Array of Strings – eine oder mehrere Rebsorten, bei Cuvées alle genannten)
- winzer (String)
- jahrgang (Number)
- preis (Number)
- kaufort (String)
- besonderheiten (String)
- geruch (Array of Strings)
- geschmack (Array of Strings)
- noteKirsten (Number 1-10)
- noteTorsten (Number 1-10)
- kommentarKirsten (String)
- kommentarTorsten (String)`
                  }
                ]
              },
              config: {
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    farbe: { type: Type.STRING },
                    geschmacksnote: { type: Type.STRING },
                    land: { type: Type.STRING },
                    anbaugebiet: { type: Type.STRING },
                    rebsorten: { type: Type.ARRAY, items: { type: Type.STRING } },
                    winzer: { type: Type.STRING },
                    jahrgang: { type: Type.INTEGER },
                    preis: { type: Type.NUMBER },
                    kaufort: { type: Type.STRING },
                    besonderheiten: { type: Type.STRING },
                    geruch: { type: Type.ARRAY, items: { type: Type.STRING } },
                    geschmack: { type: Type.ARRAY, items: { type: Type.STRING } },
                    noteKirsten: { type: Type.INTEGER },
                    noteTorsten: { type: Type.INTEGER },
                    kommentarKirsten: { type: Type.STRING },
                    kommentarTorsten: { type: Type.STRING },
                  }
                }
              }
            });

            if (response.text) {
              const extractedData = JSON.parse(response.text);
              setWine(prev => {
                const merged = { ...prev };
                Object.keys(extractedData).forEach(key => {
                  if (extractedData[key] !== undefined && extractedData[key] !== null) {
                    if (Array.isArray(extractedData[key])) {
                      (merged as any)[key] = [...new Set([...((merged as any)[key] as string[] || []), ...extractedData[key]])];
                    } else {
                      (merged as any)[key] = extractedData[key];
                    }
                  }
                });
                return merged;
              });
              setScan({ state: 'done', message: 'Diktat übernommen. Bitte kurz prüfen.' });
              if (schritt === 1) goSchritt(2);
            }
          } catch (error) {
            console.error('Error processing voice input:', error);
            setVoiceError(error instanceof MissingApiKeyError
              ? error.message
              : 'Fehler bei der Verarbeitung der Spracheingabe. Bitte versuche es erneut.');
          } finally {
            setIsProcessingVoice(false);
            stream.getTracks().forEach(track => track.stop());
          }
        };
      };

      mediaRecorder.start();
    } catch (error) {
      console.error('Error accessing microphone:', error);
      setVoiceError('Mikrofonzugriff verweigert oder nicht verfügbar.');
    }
  };

  const patch = (teil: Partial<Wine>) => setWine(prev => ({ ...prev, ...teil }));

  /** Ohne Namen geht es nicht weiter – der Hinweis steht direkt am Feld. */
  const namePruefen = () => {
    if (wine.name?.trim()) return true;
    setNameFehlt(true);
    nameRef.current?.focus();
    return false;
  };

  const saveWine = async () => {
    if (isSaving || !namePruefen()) return;
    setIsSaving(true);
    try {
      const savedId = await persistWine({ ...wine, name: wine.name!.trim() });
      showToast(`„${wine.name!.trim()}“ ist gespeichert.`);
      // Danach die Weinseite zeigen: beim Bearbeiten liegt sie im Verlauf direkt davor
      if (id) return goBack();
      // Neuer Wein: die Schritte aus dem Verlauf nehmen, damit „Zurück“ nicht ins leere Formular führt
      const ziel = () => navigate(`/wein/${savedId}`, { replace: true });
      const tiefe = (window.history.state?.idx ?? 0) - startIdx.current;
      if (tiefe > 0) {
        window.addEventListener('popstate', ziel, { once: true });
        navigate(-tiefe);
      } else ziel();
    } catch (err) {
      console.error('Speichern fehlgeschlagen:', err);
      showFehler('Speichern hat nicht geklappt. Bitte noch einmal versuchen.');
      setIsSaving(false);
    }
  };

  const deleteWine = async () => {
    const geloescht = await removeWine(Number(id));
    navigate('/');
    if (geloescht) {
      showToast(`„${geloescht.name}“ ist gelöscht.`, { label: 'Rückgängig', onClick: () => void restoreWine(geloescht) });
    }
  };

  const zurueck = () => {
    if (schritt > 1) return navigate(-1);
    const geaendert = JSON.stringify(wine) !== startStand.current;
    if (geaendert && !window.confirm(id ? 'Änderungen verwerfen?' : 'Eintragen abbrechen? Foto und Eingaben gehen verloren.')) return;
    goBack();
  };

  const hatFoto = !!(imagePreview || backPreview);
  const zweitKnopf = 'min-h-12 px-4 rounded-lg border border-line-strong bg-white font-medium flex items-center justify-center gap-2 hover:bg-field transition-colors disabled:opacity-50';
  const hauptKnopf = 'h-14 flex-1 px-5 rounded-full bg-brand text-white text-lg font-semibold flex items-center justify-center gap-2 hover:bg-brand-deep transition-colors disabled:opacity-60';
  const nebenKnopf = 'h-14 px-5 rounded-full border border-line-strong bg-white font-semibold flex items-center justify-center hover:bg-field transition-colors disabled:opacity-60';

  // ---------- Bausteine (Neu: auf drei Schritte verteilt, Bearbeiten: alles auf einer Seite) ----------

  const diktieren = (className: string) => (
    <button
      type="button"
      onClick={handleVoiceInput}
      disabled={isProcessingVoice}
      className={cn(className, isListening && 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100')}
    >
      {isProcessingVoice ? <Loader2 className="w-5 h-5 animate-spin" /> : isListening ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-5 h-5" />}
      {isListening ? 'Fertig' : isProcessingVoice ? 'Moment …' : 'Diktieren'}
    </button>
  );

  const hinweise = (
    <>
      {voiceError && (
        <Hinweis art="fehler" onClose={() => setVoiceError(null)}>{voiceError}</Hinweis>
      )}
      {scan.state !== 'idle' && (
        <Hinweis
          art={scan.state === 'scanning' ? 'laeuft' : scan.state === 'error' ? 'fehler' : 'fertig'}
          onClose={scan.state === 'scanning' ? undefined : () => setScan({ state: 'idle', message: '' })}
        >
          {scan.message}
        </Hinweis>
      )}
    </>
  );

  const kiBild = (
    <button type="button" onClick={generateAIImage} disabled={isGeneratingImage} className={cn(zweitKnopf, 'w-full')}>
      {isGeneratingImage ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
      {isGeneratingImage ? 'Bild wird erstellt …' : 'Flaschenbild von der KI erstellen lassen'}
    </button>
  );

  const foto = (
    <div className="space-y-3">
      {imagePreview ? (
        <>
          <img src={imagePreview} alt="Vorderseite des Weins" className="w-full h-72 object-contain bg-field rounded-lg" />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => pickPhoto('front', 'camera')} className={zweitKnopf}><Camera className="w-5 h-5 shrink-0" /> Neues Foto</button>
            <button type="button" onClick={() => pickPhoto('front', 'gallery')} className={zweitKnopf}><Images className="w-5 h-5 shrink-0" /> Galerie</button>
          </div>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => pickPhoto('front', 'camera')}
            className={cn('w-full rounded-lg bg-brand text-white flex flex-col items-center justify-center gap-3 hover:bg-brand-deep transition-colors', id ? 'h-40' : 'h-[min(38dvh,18rem)]')}
          >
            <Camera className="w-12 h-12" strokeWidth={1.5} />
            <span className="text-xl font-semibold">Etikett fotografieren</span>
          </button>
          <button type="button" onClick={() => pickPhoto('front', 'gallery')} className={cn(zweitKnopf, 'w-full')}>
            <Images className="w-5 h-5" /> Foto aus der Galerie wählen
          </button>
        </>
      )}

      {hatFoto && (
        <div className="rounded-lg bg-field p-4 space-y-3">
          <div className="flex items-center gap-3">
            {backPreview && <img src={backPreview} alt="Rückseite des Weins" className="w-14 h-14 object-cover rounded" />}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{backPreview ? 'Rückseite ist dabei' : 'Auch die Rückseite?'}</p>
              <p className="text-sm text-muted">{backPreview ? 'Sie wird nur ausgelesen, nicht gespeichert.' : 'Freiwillig. Dort stehen oft Geschmack und Speiseempfehlung.'}</p>
            </div>
            {backPreview && (
              <button type="button" onClick={removeBack} aria-label="Rückseite entfernen" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full hover:bg-field-strong">
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
          {!backPreview && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => pickPhoto('back', 'camera')} className={zweitKnopf}><Camera className="w-5 h-5 shrink-0" /> Foto</button>
              <button type="button" onClick={() => pickPhoto('back', 'gallery')} className={zweitKnopf}><Images className="w-5 h-5 shrink-0" /> Galerie</button>
            </div>
          )}
        </div>
      )}

      {hatFoto && (scan.state === 'idle' || scan.state === 'error') && (
        <button type="button" onClick={() => void runScan()} className={cn(zweitKnopf, 'w-full')}>
          <ScanText className="w-5 h-5" /> Etikett auslesen
        </button>
      )}
    </div>
  );

  const name = (
    <div>
      <label htmlFor="wein-name" className={BESCHRIFTUNG}>Name des Weins</label>
      {/* Mehrzeilig, damit auch lange Namen ganz zu lesen sind */}
      <textarea
        id="wein-name"
        ref={nameRef}
        rows={1}
        value={wine.name || ''}
        onChange={e => { setNameFehlt(false); patch({ name: e.target.value.replace(/\n/g, ' ') }); }}
        aria-invalid={nameFehlt}
        aria-describedby={nameFehlt ? 'wein-name-fehlt' : undefined}
        placeholder="z. B. Riesling Kabinett"
        className={cn('block w-full mt-1 font-label text-4xl leading-[1.15] font-semibold bg-transparent border-b-2 pb-1.5 outline-none resize-none overflow-hidden placeholder:font-normal', nameFehlt ? 'border-red-600' : 'border-line-strong focus:border-brand')}
      />
      {nameFehlt && <p id="wein-name-fehlt" role="alert" className="mt-2 text-red-700 font-medium">Bitte gib dem Wein noch einen Namen.</p>}
    </div>
  );

  const kernangaben = (
    <div className="space-y-6">
      <FarbWahl value={wine.farbe} onChange={farbe => patch({ farbe })} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <TextFeld label="Jahrgang" type="number" inputMode="numeric" value={wine.jahrgang || ''} onChange={e => patch({ jahrgang: parseInt(e.target.value) || undefined })} />
        <RebsortenInput
          label="Rebsorte"
          options={rebsorten}
          value={getRebsorten(wine)}
          onChange={val => patch({ rebsorten: val, rebsorte: val.join(', ') || undefined })}
        />
        <AutocompleteInput label="Land" options={laender} value={wine.land || ''} onValueChange={land => patch({ land })} />
        <AutocompleteInput label="Anbaugebiet" options={anbaugebiete} value={wine.anbaugebiet || ''} onValueChange={anbaugebiet => patch({ anbaugebiet })} />
      </div>
    </div>
  );

  const kartenZiel = wine.locationCoords ? `${wine.locationCoords.lat},${wine.locationCoords.lng}` : wine.kaufort;
  const weitereAngaben = (
    <details
      open={detailsOpen}
      onToggle={e => setDetailsOpen((e.currentTarget as HTMLDetailsElement).open)}
      className="group border-y border-line"
    >
      <summary className="flex items-center justify-between gap-3 py-4 list-none select-none">
        <span className="min-w-0">
          <span className="block font-semibold text-lg">Weitere Angaben</span>
          <span className="block text-sm text-muted truncate">{weitereSummary || 'Süße, Winzer, Preis, Kaufort, Geschmack …'}</span>
        </span>
        <ChevronDown className="w-6 h-6 shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-6 pt-2 pb-6">
        <EinfachWahl label="Süße" options={GESCHMACKSNOTEN} value={wine.geschmacksnote} onChange={geschmacksnote => patch({ geschmacksnote })} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <AutocompleteInput label="Winzer" options={winzerList} value={wine.winzer || ''} onValueChange={winzer => patch({ winzer })} />
          <TextFeld label="Preis in Euro" type="number" inputMode="decimal" step="0.01" value={wine.preis || ''} onChange={e => patch({ preis: parseFloat(e.target.value) || undefined })} />
          <KaufdatumInput value={wine.kaufdatum} onChange={kaufdatum => patch({ kaufdatum })} />
          <div className="space-y-2">
            <TextFeld label="Gekauft oder getrunken in" placeholder="Geschäft, Restaurant, Ort …" value={wine.kaufort || ''} onChange={e => patch({ kaufort: e.target.value })} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <button type="button" onClick={handleGetLocation} disabled={isLocating} className={cn(zweitKnopf, 'min-h-11')}>
                {isLocating ? <Loader2 className="w-5 h-5 animate-spin" /> : wine.locationCoords ? <Check className="w-5 h-5" /> : <MapPin className="w-5 h-5" />}
                {wine.locationCoords ? 'Standort gemerkt' : 'Ich bin gerade hier'}
              </button>
              {kartenZiel && (
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(kartenZiel)}`} target="_blank" rel="noopener noreferrer" className="h-11 flex items-center text-brand underline underline-offset-4">
                  Auf der Karte ansehen
                </a>
              )}
            </div>
          </div>
        </div>
        <BegriffWahl label="Geruch" vorschlaege={PREDEFINED_GERUCH} value={wine.geruch} onChange={geruch => patch({ geruch })} />
        <BegriffWahl label="Geschmack" vorschlaege={PREDEFINED_GESCHMACK} value={wine.geschmack} onChange={geschmack => patch({ geschmack })} />
        <TextFeld label="Besonderheiten" placeholder="z. B. bio oder vegan" value={wine.besonderheiten || ''} onChange={e => patch({ besonderheiten: e.target.value })} />
      </div>
    </details>
  );

  const bewertungen = (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-8">
      <BewertungsFeld name="Kirsten" note={wine.noteKirsten} kommentar={wine.kommentarKirsten} onNote={noteKirsten => patch({ noteKirsten })} onKommentar={kommentarKirsten => patch({ kommentarKirsten })} />
      <BewertungsFeld name="Torsten" note={wine.noteTorsten} kommentar={wine.kommentarTorsten} onNote={noteTorsten => patch({ noteTorsten })} onKommentar={kommentarTorsten => patch({ kommentarTorsten })} />
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto pb-24">
      <header className="sticky top-0 bg-white pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 z-20">
        <div className="flex items-center gap-1">
          <button type="button" onClick={zurueck} aria-label={schritt > 1 ? 'Einen Schritt zurück' : 'Abbrechen'} className="w-11 h-11 -ml-2.5 shrink-0 flex items-center justify-center hover:bg-field rounded-full transition-colors">
            {schritt > 1 ? <ArrowLeft className="w-6 h-6" /> : <X className="w-6 h-6" />}
          </button>
          <span className="flex-1 min-w-0 truncate font-semibold text-lg">{id ? 'Wein bearbeiten' : 'Neuer Wein'}</span>
          {schritt !== 1 && diktieren('h-11 px-3.5 rounded-full border border-line-strong text-[15px] font-medium flex items-center gap-1.5 hover:bg-field transition-colors')}
        </div>
        {!id && (
          <ol className="mt-2 grid grid-cols-3 gap-2" aria-label="Fortschritt">
            {SCHRITTE.map((titel, i) => (
              <li key={titel} aria-current={schritt === i + 1 ? 'step' : undefined} className={cn('text-sm', schritt === i + 1 ? 'font-semibold' : 'text-muted')}>
                <span className={cn('block h-1.5 rounded-full mb-1.5 transition-colors', i < schritt ? 'bg-brand' : 'bg-line')} />
                {titel}
              </li>
            ))}
          </ol>
        )}
      </header>

      {/* Kamera direkt öffnen bzw. Galerie – zwei Felder, weil Android sonst oft nur die Galerie anbietet */}
      <input type="file" accept="image/*" capture="environment" className="hidden" ref={cameraInputRef} onChange={handleImageUpload} />
      <input type="file" accept="image/*" className="hidden" ref={galleryInputRef} onChange={handleImageUpload} />

      <div className="pt-4 space-y-6">
        {schritt === 1 && (
          <>
            <SchrittTitel titel="Zeig mir das Etikett">
              {getApiKey() ? 'Name, Jahrgang und Herkunft trage ich dann für dich ein.' : 'Das Foto erscheint später in eurer Weinliste.'}
            </SchrittTitel>
            {hinweise}
            {foto}
            {!hatFoto && diktieren(cn(zweitKnopf, 'w-full'))}
          </>
        )}

        {schritt === 2 && (
          <>
            <SchrittTitel titel={wine.name ? 'Stimmt das so?' : 'Welcher Wein ist es?'}>
              Nur der Name muss sein, alles andere ist freiwillig.
            </SchrittTitel>
            {hinweise}
            {name}
            {kernangaben}
            {weitereAngaben}
            {!imagePreview && kiBild}
          </>
        )}

        {schritt === 3 && (
          <>
            <SchrittTitel titel="Wie schmeckt er euch?">Noten könnt ihr auch später noch vergeben.</SchrittTitel>
            {hinweise}
            {bewertungen}
          </>
        )}

        {id && (
          <>
            {hinweise}
            {name}
            {bewertungen}
            {foto}
            {kernangaben}
            {weitereAngaben}
            {kiBild}
            <button type="button" onClick={deleteWine} className="w-full min-h-12 rounded-lg text-red-700 font-medium flex items-center justify-center gap-2 hover:bg-red-50 transition-colors">
              <Trash2 className="w-5 h-5" /> Wein löschen
            </button>
          </>
        )}
      </div>

      {/* Der nächste Schritt liegt immer unten in Daumennähe */}
      <div className="fixed bottom-0 inset-x-0 md:left-64 z-30 bg-white border-t border-line px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="max-w-2xl mx-auto flex gap-2">
          {schritt === 1 && (
            <button type="button" onClick={() => goSchritt(2)} className={hatFoto ? hauptKnopf : cn(nebenKnopf, 'flex-1')}>
              {hatFoto ? 'Weiter' : 'Ohne Foto weiter'}
            </button>
          )}
          {schritt === 2 && (
            <>
              <button type="button" onClick={saveWine} disabled={isSaving} className={nebenKnopf}>Gleich speichern</button>
              <button type="button" onClick={() => { if (namePruefen()) goSchritt(3); }} className={hauptKnopf}>Weiter</button>
            </>
          )}
          {(schritt === 3 || id) && (
            <button type="button" onClick={saveWine} disabled={isSaving} className={hauptKnopf}>
              {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-6 h-6" />} {id ? 'Speichern' : 'Wein speichern'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function SchrittTitel({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <div>
      <h1 className="font-label text-4xl font-semibold leading-none">{titel}</h1>
      <p className="mt-2 text-muted">{children}</p>
    </div>
  );
}

function Hinweis({ art, onClose, children }: { art: 'laeuft' | 'fertig' | 'fehler'; onClose?: () => void; children: ReactNode }) {
  const Icon = { laeuft: Loader2, fertig: CheckCircle2, fehler: AlertTriangle }[art];
  return (
    <div role="status" className={cn('pl-4 pr-1.5 py-1.5 min-h-14 rounded-lg flex items-center gap-3', art === 'fehler' ? 'bg-amber-100 text-amber-950' : 'bg-brand-soft text-brand-deep')}>
      <Icon className={cn('w-5 h-5 shrink-0', art === 'laeuft' && 'animate-spin')} />
      <span className="flex-1 min-w-0 py-1.5">{children}</span>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Hinweis schließen" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-md hover:bg-black/5">
          <X className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}
