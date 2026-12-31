import React from 'react';
import { db } from '../db';
import { ChevronDown, Download, FileText, Table, Upload } from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { importWines } from '../lib/wineRepo';
import { Abschnitt, KNOPF_HAUPT, KNOPF_NEBEN } from '../components/Abschnitt';
import { KiZugangSection } from '../components/KiZugangSection';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { showFehler, showToast } from '../lib/toast';
import { CloudSyncSection } from '../components/CloudSyncSection';
import { formatKaufdatum, rebsortenText } from '../lib/wineFields';

/** z. B. "wein-guide-sicherung-2026-12-31" */
const dateiname = (art: string) => `wein-guide-${art}-${new Date().toISOString().slice(0, 10)}`;

export default function Settings() {
  const status = useSyncStatus();

  const exportDataJSON = async () => {
    const wines = await db.wines.toArray();
    // Als Blob statt als Adresse: Mit vielen Fotos wird die Datei sonst zu groß für den Browser
    const url = URL.createObjectURL(new Blob([JSON.stringify(wines)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${dateiname('sicherung')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const exportDataExcel = async () => {
    const wines = await db.wines.toArray();
    
    // Prepare data for Excel (flattening arrays and removing images to keep file size reasonable)
    const excelData = wines.map(wine => ({
      Name: wine.name,
      Farbe: wine.farbe || '',
      Geschmacksnote: wine.geschmacksnote || '',
      Land: wine.land || '',
      Anbaugebiet: wine.anbaugebiet || '',
      Rebsorte: rebsortenText(wine),
      Winzer: wine.winzer || '',
      Jahrgang: wine.jahrgang || '',
      Preis: wine.preis || '',
      Kaufort: wine.kaufort || '',
      Kaufdatum: formatKaufdatum(wine.kaufdatum),
      Besonderheiten: wine.besonderheiten || '',
      Geruch: wine.geruch?.join(', ') || '',
      Geschmack: wine.geschmack?.join(', ') || '',
      'Note Kirsten': wine.noteKirsten || '',
      'Note Torsten': wine.noteTorsten || '',
      'Kommentar Kirsten': wine.kommentarKirsten || '',
      'Kommentar Torsten': wine.kommentarTorsten || '',
    }));

    const worksheet = XLSX.utils.json_to_sheet(excelData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Weine");
    XLSX.writeFile(workbook, `${dateiname('weinliste')}.xlsx`);
  };

  const exportDataPDF = async () => {
    const wines = await db.wines.toArray();
    const doc = new jsPDF('landscape');
    
    doc.text("Wein-Guide von Kirsten & Torsten", 14, 15);
    
    const tableColumn = ["Name", "Farbe", "Land", "Rebsorte", "Jahrgang", "Preis", "Note K", "Note T"];
    const tableRows = wines.map(wine => [
      wine.name,
      wine.farbe || '',
      wine.land || '',
      rebsortenText(wine),
      wine.jahrgang?.toString() || '',
      wine.preis ? `${wine.preis.toFixed(2)} €` : '',
      wine.noteKirsten?.toString() || '',
      wine.noteTorsten?.toString() || ''
    ]);

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 20,
      theme: 'grid',
      styles: { fontSize: 8 },
      headStyles: { fillColor: [27, 66, 54] }
    });

    doc.save(`${dateiname('weinliste')}.pdf`);
  };

  const importData = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // dieselbe Datei erneut wählen können
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const wines = JSON.parse(event.target?.result as string);
        if (Array.isArray(wines)) {
          const count = await importWines(wines);
          showToast(count === 1 ? '1 Wein ist zurückgeholt.' : `${count} Weine sind zurückgeholt.`);
        } else {
          showFehler('In dieser Datei stecken keine Weine. Bitte die gespeicherte Sicherung auswählen.');
        }
      } catch (err) {
        showFehler('Diese Datei lässt sich nicht lesen. Bitte die gespeicherte Sicherung auswählen.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <h1 className="font-label text-4xl font-semibold leading-none">Einstellungen</h1>

      <CloudSyncSection />
      <KiZugangSection />

      <Abschnitt titel="Eigene Kopie" text="Speichert alle Weine mit Fotos und Noten als Datei auf diesem Gerät, zur Sicherheit oder für ein neues Handy.">
        <div className="flex flex-col sm:flex-row flex-wrap gap-2">
          <button onClick={exportDataJSON} className={KNOPF_HAUPT}><Download className="w-5 h-5" /> Sicherung speichern</button>
          <label className={`${KNOPF_NEBEN} has-focus-visible:outline-2`}>
            <Upload className="w-5 h-5" /> Sicherung zurückholen
            <input type="file" accept=".json" className="sr-only" onChange={importData} />
          </label>
          <button onClick={exportDataPDF} className={KNOPF_NEBEN}><FileText className="w-5 h-5" /> Weinliste als PDF</button>
        </div>
      </Abschnitt>

      <details className="group border-y border-line">
        <summary className="flex items-center justify-between gap-3 py-4 list-none select-none">
          <span className="font-semibold text-lg">Erweitert</span>
          <ChevronDown className="w-6 h-6 text-muted transition-transform group-open:rotate-180" />
        </summary>
        <div className="pb-6 space-y-6">
          <button onClick={exportDataExcel} className={`${KNOPF_NEBEN} w-full sm:w-auto`}><Table className="w-5 h-5" /> Weinliste für Excel</button>
          <dl className="space-y-4">
            <div>
              <dt className="font-semibold">Online-Sicherung antwortet nicht?</dt>
              <dd className="text-muted">Dann ist die Datenbank vermutlich pausiert: im Supabase-Dashboard „Restore project“ anklicken und nach etwa 2 Minuten erneut anmelden.</dd>
            </div>
            {status.error && (
              <div>
                <dt className="font-semibold">Letzte Fehlermeldung</dt>
                <dd className="text-muted break-words">{status.error}</dd>
              </div>
            )}
            <div>
              <dt className="font-semibold">Technik</dt>
              <dd className="text-muted">Datenbank: Supabase. KI: Google Gemini. Sicherungsdatei: JSON.</dd>
            </div>
          </dl>
        </div>
      </details>

      <section className="text-sm text-muted space-y-2">
        <h2 className="font-semibold text-ink">Rechtlicher Hinweis</h2>
        <p>
          Dieses Tool und die darin gesammelten Daten (inklusive Bilder und Bewertungen) sind ausschließlich für die private, nicht-kommerzielle Nutzung durch den Betreiber und dessen Freunde bestimmt.
        </p>
        <p>
          Eine kommerzielle Weiterverwendung der Datenbank oder der Inhalte ist ausgeschlossen.
        </p>
      </section>
    </div>
  );
}
