import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { db, type Wine } from '../db';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Save, ArrowLeft, X, Image as ImageIcon, Images, MapPin, Check, Mic, Loader2, Plus, Sparkles, ScanText, AlertTriangle, ChevronDown } from 'lucide-react';
import { PREDEFINED_REBSORTEN, PREDEFINED_ANBAUGEBIETE, PREDEFINED_LAENDER, PREDEFINED_GESCHMACK, PREDEFINED_GERUCH } from '../data/wineData';
import { AutocompleteInput } from '../components/AutocompleteInput';
import { RebsortenInput } from '../components/RebsortenInput';
import { KaufdatumInput } from '../components/KaufdatumInput';
import { getRebsorten, normalizeWine, rebsortenText } from '../lib/wineFields';
import { Tooltip } from '../components/Tooltip';
import { Type } from '@google/genai';
import { getApiKey, getGemini, MODELS, MissingApiKeyError } from '../lib/ai';
import { fillEmptyFields, scanLabel, SCAN_FELDER } from '../lib/labelScan';
import { formatKaufdatum } from '../lib/wineFields';
import { saveWine as persistWine, deleteWine as removeWine } from '../lib/wineRepo';
import { compressImage } from '../lib/image';
import { useGoBack } from '../hooks/useGoBack';
import { useThemeColor } from '../hooks/useThemeColor';

const GESCHMACKSNOTEN = ['Trocken', 'Halbtrocken', 'Feinherb', 'Lieblich', 'Süß'];
const FARBEN = ['Weiß', 'Rot', 'Rosé', 'Orange'];

/**
 * Neues Formular pro Wein: Ohne den key würde React beim Wechsel von
 * „Bearbeiten“ zu „Neu“ das alte Formular samt Inhalt weiterverwenden –
 * Speichern hätte dann den bearbeiteten Wein überschrieben.
 */
export default function WineFormRoute() {
  const { id } = useParams();
  const location = useLocation();
  return <WineForm key={location.key} id={id} />;
}

function WineForm({ id }: { id?: string }) {
  const navigate = useNavigate();
  useThemeColor('#ffffff');
  const goBack = useGoBack(id ? `/wein/${id}` : '/');
  const [wine, setWine] = useState<Partial<Wine>>({
    name: '',
    geruch: [],
    geschmack: [],
    kaufdatum: new Date().toISOString().split('T')[0],
  });
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [customGeruch, setCustomGeruch] = useState('');
  const [customGeschmack, setCustomGeschmack] = useState('');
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
  }, [wine.name]);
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
        ? { state: 'done', message: `${filled.length} ${filled.length === 1 ? 'Feld' : 'Felder'} vom Etikett übernommen (${filled.map(f => SCAN_FELDER[f]).join(', ')}) – bitte kurz prüfen.` }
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
         alert('Das Bild konnte nicht generiert werden.');
      }
    } catch (err: any) {
      console.error(err);
      alert('Fehler bei der Bildgenerierung: ' + err.message);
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

  const detailsSummary = [
    wine.farbe,
    getRebsorten(wine).join(', '),
    [wine.land, wine.anbaugebiet].filter(Boolean).join(' / '),
    wine.jahrgang,
    wine.geschmacksnote,
    wine.winzer,
    formatKaufdatum(wine.kaufdatum),
  ].filter(Boolean).join(' · ');

  useEffect(() => {
    if (id) {
      db.wines.get(Number(id)).then(w => {
        if (w) {
          setWine(normalizeWine(w));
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

  const toggleTag = (field: 'geruch' | 'geschmack', tag: string) => {
    setWine(prev => {
      const current = prev[field] || [];
      if (current.includes(tag)) {
        return { ...prev, [field]: current.filter(t => t !== tag) };
      } else {
        return { ...prev, [field]: [...current, tag] };
      }
    });
  };

  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      alert('Geolokalisierung wird von deinem Browser nicht unterstützt.');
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
        alert('Fehler beim Abrufen des Standorts.');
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

  const saveWine = async () => {
    if (!wine.name) {
      alert('Bitte einen Namen eingeben.');
      return;
    }

    const savedId = await persistWine(wine);
    // Danach die Weinseite zeigen: beim Bearbeiten liegt sie im Verlauf direkt davor
    if (id) goBack();
    else navigate(`/wein/${savedId}`, { replace: true });
  };

  const deleteWine = async () => {
    if (id && window.confirm('Wein wirklich löschen?')) {
      await removeWine(Number(id));
      navigate('/');
    }
  };

  return (
    <div className="max-w-2xl mx-auto pb-12">
      <div className="flex items-center justify-between mb-6 sticky top-0 bg-white pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 z-20 border-b border-line">
        <div className="flex items-center gap-2">
          <button onClick={goBack} aria-label="Zurück" className="w-11 h-11 -ml-2 flex items-center justify-center hover:bg-field rounded-full transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-label text-2xl font-semibold leading-none">{id ? 'Wein bearbeiten' : 'Neuer Wein'}</h1>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={handleVoiceInput} 
            disabled={isProcessingVoice}
            className={`flex items-center gap-2 px-3 h-11 rounded-full font-medium text-sm transition-colors border ${isListening ? 'bg-red-50 text-red-600 border-red-200 animate-pulse' : 'bg-white text-ink border-line hover:bg-field'}`}
            aria-label={isListening ? 'Aufnahme stoppen' : 'Diktieren'}
            title={isListening ? "Aufnahme stoppen" : "Wein per Spracheingabe erfassen"}
          >
            {isProcessingVoice ? <Loader2 className="w-4 h-4 animate-spin" /> : (isListening ? <div className="w-3 h-3 bg-red-600 rounded-sm" /> : <Mic className="w-4 h-4" />)}
            <span className="hidden sm:inline">{isListening ? 'Aufnahme stoppen' : isProcessingVoice ? 'Verarbeitet...' : 'Diktieren'}</span>
          </button>
          <button onClick={saveWine} className="flex items-center gap-2 bg-brand text-white px-4 h-11 rounded-full font-semibold text-sm hover:bg-brand-deep transition-colors">
            <Save className="w-4 h-4 hidden sm:block" /> Speichern
          </button>
        </div>
      </div>

      {voiceError && (
        <div className="mb-6 p-3 bg-red-50 border border-red-200 text-red-600 rounded-md text-sm flex items-center justify-between">
          <span>{voiceError}</span>
          <button onClick={() => setVoiceError(null)} className="p-1 hover:bg-red-100 rounded-md">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="space-y-8">
        {/* Basic Info */}
        <section className="space-y-4">
          <div>
            {/* Mehrzeilig, damit auch lange Namen ganz zu lesen sind */}
            <textarea
              ref={nameRef}
              rows={1}
              aria-label="Name des Weins"
              placeholder="Name des Weins *"
              value={wine.name || ''}
              onChange={e => setWine({ ...wine, name: e.target.value.replace(/\n/g, ' ') })}
              className="block w-full font-label text-4xl leading-[1.1] font-semibold bg-transparent border-b border-line-strong focus:border-brand pb-2 outline-none resize-none overflow-hidden"
            />
          </div>

          {/* Image Upload */}
          <div 
            className="relative h-64 w-full bg-field rounded-lg border-2 border-dashed border-line flex flex-col items-center justify-center hover:bg-field-strong transition-colors overflow-hidden"
          >
            {imagePreview ? (
              <>
                <img src={imagePreview} alt="Preview" className="w-full h-full object-contain" />
                <div className="absolute inset-0 bg-black/40 opacity-0 hover:opacity-100 transition-opacity flex flex-col justify-center items-center gap-3 text-white">
                  <button 
                    onClick={generateAIImage}
                    disabled={isGeneratingImage}
                    className="flex items-center gap-2 px-4 py-2 bg-brand hover:bg-brand-deep rounded-md transition-colors text-sm font-medium disabled:opacity-50"
                  >
                    {isGeneratingImage ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    Neues KI-Bild
                  </button>
                </div>
              </>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-muted p-4 gap-4">
                <button
                  onClick={(e) => { e.stopPropagation(); pickPhoto('front', 'camera'); }}
                  className="flex flex-col items-center gap-2 hover:text-ink transition-colors"
                >
                  <ImageIcon className="w-8 h-8" />
                  <span className="text-sm font-medium">Etikett fotografieren</span>
                </button>
                
                <div className="flex items-center gap-2 w-full max-w-[200px]">
                  <div className="h-px bg-line-strong flex-1" />
                  <span className="text-xs text-muted uppercase tracking-wider font-semibold">Oder</span>
                  <div className="h-px bg-line-strong flex-1" />
                </div>

                <button 
                  onClick={generateAIImage}
                  disabled={isGeneratingImage}
                  className="flex items-center gap-2 px-4 py-2 bg-brand-soft text-brand hover:bg-line rounded-full text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {isGeneratingImage ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {isGeneratingImage ? 'Wird generiert...' : 'Etikett mit KI generieren'}
                </button>
              </div>
            )}
            {/* Kamera direkt öffnen bzw. Galerie – zwei Felder, weil Android sonst oft nur die Galerie anbietet */}
            <input type="file" accept="image/*" capture="environment" className="hidden" ref={cameraInputRef} onChange={handleImageUpload} />
            <input type="file" accept="image/*" className="hidden" ref={galleryInputRef} onChange={handleImageUpload} />
          </div>

          {/* Fotos: Vorderseite (wird gespeichert) und Rückseite (nur zum Auslesen) */}
          <div className="space-y-2">
            <PhotoRow
              title="Vorderseite"
              hint={imagePreview ? 'Foto ersetzen' : undefined}
              onCamera={() => pickPhoto('front', 'camera')}
              onGallery={() => pickPhoto('front', 'gallery')}
            />
            <PhotoRow
              title="Rückseite"
              hint={backPreview ? 'wird mit ausgelesen, nicht gespeichert' : 'optional – dort stehen oft Geschmack und Speiseempfehlung'}
              thumb={backPreview}
              onRemove={backPreview ? removeBack : undefined}
              onCamera={() => pickPhoto('back', 'camera')}
              onGallery={() => pickPhoto('back', 'gallery')}
            />
          </div>

          {/* Etikett-Scan */}
          {scan.state !== 'idle' && (
            <div
              className={`p-3 rounded-md text-sm flex items-start justify-between gap-2 border ${scan.state === 'error' ? 'bg-amber-50 border-amber-200 text-amber-800' : scan.state === 'scanning' ? 'bg-brand-soft border-line-strong text-brand' : 'bg-green-50 border-green-200 text-green-800'}`}
              role="status"
            >
              <span className="flex items-start gap-2">
                {scan.state === 'scanning' ? <Loader2 className="w-4 h-4 mt-0.5 shrink-0 animate-spin" /> : scan.state === 'error' ? <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> : <ScanText className="w-4 h-4 mt-0.5 shrink-0" />}
                <span>{scan.message}</span>
              </span>
              {scan.state !== 'scanning' && (
                <button type="button" onClick={() => setScan({ state: 'idle', message: '' })} className="p-0.5 rounded hover:bg-black/5" aria-label="Hinweis schließen">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
          {(imagePreview || backPreview) && scan.state !== 'scanning' && (
            <button
              type="button"
              onClick={() => void runScan()}
              className="flex items-center gap-2 px-3 py-1.5 bg-white border border-line rounded-md text-sm font-medium text-ink hover:bg-field transition-colors"
            >
              <ScanText className="w-4 h-4" /> Etikett auslesen
            </button>
          )}
        </section>

        {/* Ratings */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-4 bg-field p-4 rounded-lg">
            <h3 className="font-semibold">Bewertung Kirsten</h3>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted">Note (1-10)</label>
              <div className="flex gap-1">
                {[1,2,3,4,5,6,7,8,9,10].map(n => (
                  <button
                    key={n}
                    aria-label={`Kirsten: Note ${n}`}
                    onClick={() => setWine({ ...wine, noteKirsten: n })}
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium transition-colors ${(wine.noteKirsten || 0) >= n ? 'bg-brand text-white' : 'bg-white text-muted hover:bg-brand-soft'}`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted">Kommentar</label>
              <textarea
                value={wine.kommentarKirsten || ''}
                onChange={e => setWine({ ...wine, kommentarKirsten: e.target.value })}
                rows={3}
                className="w-full p-2 bg-white border border-transparent focus:border-line rounded-md text-sm outline-none resize-none"
              />
            </div>
          </div>

          <div className="space-y-4 bg-field p-4 rounded-lg">
            <h3 className="font-semibold">Bewertung Torsten</h3>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted">Note (1-10)</label>
              <div className="flex gap-1">
                {[1,2,3,4,5,6,7,8,9,10].map(n => (
                  <button
                    key={n}
                    aria-label={`Torsten: Note ${n}`}
                    onClick={() => setWine({ ...wine, noteTorsten: n })}
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium transition-colors ${(wine.noteTorsten || 0) >= n ? 'bg-brand text-white' : 'bg-white text-muted hover:bg-brand-soft'}`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted">Kommentar</label>
              <textarea
                value={wine.kommentarTorsten || ''}
                onChange={e => setWine({ ...wine, kommentarTorsten: e.target.value })}
                rows={3}
                className="w-full p-2 bg-white border border-transparent focus:border-line rounded-md text-sm outline-none resize-none"
              />
            </div>
          </div>
        </section>

        {/* Details: eingeklappt, damit das Eintragen schnell bleibt */}
        <details
          open={detailsOpen}
          onToggle={e => setDetailsOpen((e.currentTarget as HTMLDetailsElement).open)}
          className="group border-t border-line pt-4"
        >
          <summary className="flex items-center justify-between gap-2 cursor-pointer list-none select-none">
            <span className="min-w-0">
              <span className="block font-semibold">Details</span>
              <span className="block text-xs text-muted truncate">{detailsSummary || 'Farbe, Rebsorte, Herkunft, Geruch & Geschmack …'}</span>
            </span>
            <ChevronDown className="w-5 h-5 shrink-0 text-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-8 pt-6">
          {/* Characteristics */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted">Farbe</label>
              <select
                value={wine.farbe || ''}
                onChange={e => setWine({ ...wine, farbe: e.target.value })}
                className="w-full p-2 bg-field border border-transparent focus:border-line focus:bg-white rounded-md text-sm outline-none"
              >
                <option value="">Auswählen...</option>
                {FARBEN.map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted">Geschmacksnote</label>
              <select
                value={wine.geschmacksnote || ''}
                onChange={e => setWine({ ...wine, geschmacksnote: e.target.value })}
                className="w-full p-2 bg-field border border-transparent focus:border-line focus:bg-white rounded-md text-sm outline-none"
              >
                <option value="">Auswählen...</option>
                {GESCHMACKSNOTEN.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
          </section>

          {/* Tags */}
          <section className="space-y-6">
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted">Geruch</label>
              <div className="flex flex-wrap gap-2">
                {PREDEFINED_GERUCH.map(tag => {
                  const isActive = wine.geruch?.includes(tag.term);
                  return (
                    <Tooltip key={tag.term} content={tag.description}>
                      <button
                        type="button"
                        onClick={() => toggleTag('geruch', tag.term)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${isActive ? 'bg-brand text-white border-brand' : 'bg-white text-muted border-line hover:bg-field'}`}
                      >
                        {tag.term}
                      </button>
                    </Tooltip>
                  );
                })}
                {wine.geruch?.filter(t => !PREDEFINED_GERUCH.some(pt => pt.term === t)).map(tag => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag('geruch', tag)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-colors border bg-brand-soft text-brand border-line-strong hover:bg-line"
                    title="Eigenen Begriff entfernen"
                  >
                    {tag}
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="text"
                  value={customGeruch}
                  onChange={e => setCustomGeruch(e.target.value)}
                  placeholder="Eigener Begriff..."
                  className="flex-1 rounded-md border border-line px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand/20"
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (customGeruch.trim()) {
                        if (!wine.geruch?.includes(customGeruch.trim())) {
                          setWine({ ...wine, geruch: [...(wine.geruch || []), customGeruch.trim()] });
                        }
                        setCustomGeruch('');
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (customGeruch.trim()) {
                      if (!wine.geruch?.includes(customGeruch.trim())) {
                        setWine({ ...wine, geruch: [...(wine.geruch || []), customGeruch.trim()] });
                      }
                      setCustomGeruch('');
                    }
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 bg-field border border-line rounded-md text-sm font-medium hover:bg-line text-ink transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Hinzufügen
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-muted">Geschmack</label>
              <div className="flex flex-wrap gap-2">
                {PREDEFINED_GESCHMACK.map(tag => {
                  const isActive = wine.geschmack?.includes(tag.term);
                  return (
                    <Tooltip key={tag.term} content={tag.description}>
                      <button
                        type="button"
                        onClick={() => toggleTag('geschmack', tag.term)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${isActive ? 'bg-brand text-white border-brand' : 'bg-white text-muted border-line hover:bg-field'}`}
                      >
                        {tag.term}
                      </button>
                    </Tooltip>
                  );
                })}
                {wine.geschmack?.filter(t => !PREDEFINED_GESCHMACK.some(pt => pt.term === t)).map(tag => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag('geschmack', tag)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-colors border bg-brand-soft text-brand border-line-strong hover:bg-line"
                    title="Eigenen Begriff entfernen"
                  >
                    {tag}
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="text"
                  value={customGeschmack}
                  onChange={e => setCustomGeschmack(e.target.value)}
                  placeholder="Eigener Begriff..."
                  className="flex-1 rounded-md border border-line px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand/20"
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (customGeschmack.trim()) {
                        if (!wine.geschmack?.includes(customGeschmack.trim())) {
                          setWine({ ...wine, geschmack: [...(wine.geschmack || []), customGeschmack.trim()] });
                        }
                        setCustomGeschmack('');
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (customGeschmack.trim()) {
                      if (!wine.geschmack?.includes(customGeschmack.trim())) {
                        setWine({ ...wine, geschmack: [...(wine.geschmack || []), customGeschmack.trim()] });
                      }
                      setCustomGeschmack('');
                    }
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 bg-field border border-line rounded-md text-sm font-medium hover:bg-line text-ink transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Hinzufügen
                </button>
              </div>
            </div>
          </section>

          {/* Details */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <RebsortenInput
              label="Rebsorte(n)"
              options={rebsorten}
              value={getRebsorten(wine)}
              onChange={(val) => setWine(prev => ({ ...prev, rebsorten: val, rebsorte: val.join(', ') || undefined }))}
            />

            <AutocompleteInput
              label="Winzer"
              options={winzerList}
              value={wine.winzer || ''}
              onValueChange={(val) => setWine({ ...wine, winzer: val })}
            />

            <AutocompleteInput
              label="Land"
              options={laender}
              value={wine.land || ''}
              onValueChange={(val) => setWine({ ...wine, land: val })}
            />

            <AutocompleteInput
              label="Anbaugebiet"
              options={anbaugebiete}
              value={wine.anbaugebiet || ''}
              onValueChange={(val) => setWine({ ...wine, anbaugebiet: val })}
            />

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted">Jahrgang</label>
              <input
                type="number"
                value={wine.jahrgang || ''}
                onChange={e => setWine({ ...wine, jahrgang: parseInt(e.target.value) || undefined })}
                className="w-full p-2 bg-field border border-transparent focus:border-line focus:bg-white rounded-md text-sm outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted">Preis (€)</label>
              <input
                type="number"
                step="0.01"
                value={wine.preis || ''}
                onChange={e => setWine({ ...wine, preis: parseFloat(e.target.value) || undefined })}
                className="w-full p-2 bg-field border border-transparent focus:border-line focus:bg-white rounded-md text-sm outline-none"
              />
            </div>

            <KaufdatumInput
              value={wine.kaufdatum}
              onChange={(val) => setWine(prev => ({ ...prev, kaufdatum: val }))}
            />

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted">Kauf- / Genussort</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={wine.kaufort || ''}
                  onChange={e => setWine({ ...wine, kaufort: e.target.value })}
                  className="flex-1 p-2 bg-field border border-transparent focus:border-line focus:bg-white rounded-md text-sm outline-none"
                  placeholder="Geschäft, Restaurant, Ort..."
                />
                <button
                  type="button"
                  onClick={handleGetLocation}
                  disabled={isLocating}
                  className="px-3 py-2 bg-field border border-transparent hover:border-line rounded-md text-ink transition-colors flex items-center justify-center"
                  title="Aktuellen Standort (GPS) speichern"
                >
                  <MapPin className="w-4 h-4" />
                </button>
              </div>
              {wine.locationCoords ? (
                <p className="text-xs text-green-600 flex items-center gap-1 mt-1">
                  <Check className="w-3 h-3" /> GPS-Koordinaten gespeichert
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${wine.locationCoords.lat},${wine.locationCoords.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand underline ml-1"
                  >
                    (Karte ansehen)
                  </a>
                </p>
              ) : wine.kaufort ? (
                <p className="text-xs mt-1">
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(wine.kaufort)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand underline flex items-center gap-1"
                  >
                    <MapPin className="w-3 h-3" /> Auf Google Maps suchen
                  </a>
                </p>
              ) : null}
            </div>
          </section>

          <section className="space-y-1.5">
            <label className="text-sm font-medium text-muted">Besonderheiten (Bio, Vegan, etc.)</label>
            <input
              type="text"
              value={wine.besonderheiten || ''}
              onChange={e => setWine({ ...wine, besonderheiten: e.target.value })}
              className="w-full p-2 bg-field border border-transparent focus:border-line focus:bg-white rounded-md text-sm outline-none"
            />
          </section>
          </div>
        </details>

        {id && (
          <div className="pt-8 flex justify-end">
            <button onClick={deleteWine} className="text-red-600 hover:text-red-700 text-sm font-medium px-4 py-2 hover:bg-red-50 rounded-md transition-colors">
              Wein löschen
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Eine Zeile mit „Fotografieren“ und „Galerie“ für eine Etikett-Seite */
function PhotoRow({ title, hint, thumb, onCamera, onGallery, onRemove }: {
  title: string;
  hint?: string;
  thumb?: string | null;
  onCamera: () => void;
  onGallery: () => void;
  onRemove?: () => void;
}) {
  const btn = 'flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-line rounded-md text-sm font-medium text-ink hover:bg-field transition-colors';
  return (
    <div className="p-2 bg-field rounded-lg space-y-2">
      <div className="flex items-center gap-3">
        {thumb && (
          <div className="relative shrink-0">
            <img src={thumb} alt={title} className="w-12 h-12 object-cover rounded" />
            {onRemove && (
              <button type="button" onClick={onRemove} aria-label={`${title} entfernen`} className="absolute -top-1.5 -right-1.5 bg-white border border-line rounded-full p-0.5">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold">{title}</p>
          {hint && <p className="text-xs text-muted">{hint}</p>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onCamera} className={btn}>
          <Camera className="w-4 h-4" /> Fotografieren
        </button>
        <button type="button" onClick={onGallery} className={btn}>
          <Images className="w-4 h-4" /> Galerie
        </button>
      </div>
    </div>
  );
}
