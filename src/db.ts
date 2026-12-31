import Dexie, { type EntityTable } from 'dexie';
import { splitRebsorten } from './lib/wineFields';

export interface Wine {
  id?: number;
  name: string;
  image?: string; // base64
  geschmacksnote?: string;
  farbe?: string;
  geruch?: string[];
  geschmack?: string[];
  /** "JJJJ-MM-TT", "JJJJ-MM" oder "JJJJ" – je nachdem, wie genau man es noch weiß */
  kaufdatum?: string;
  kaufort?: string;
  genussort?: string;
  locationCoords?: { lat: number; lng: number };
  preis?: number;
  land?: string;
  anbaugebiet?: string;
  jahrgang?: number;
  /** Alt: eine Rebsorte als Text. Wird weiter als lesbarer Text mitgeschrieben. */
  rebsorte?: string;
  /** Eine oder mehrere Rebsorten (Cuvée) */
  rebsorten?: string[];
  winzer?: string;
  besonderheiten?: string;
  noteKirsten?: number;
  noteTorsten?: number;
  kommentarKirsten?: string;
  kommentarTorsten?: string;
  createdAt: number;
  // --- Synchronisation (Stufe 2) ---
  /** Geräteübergreifende ID, identisch mit der ID in Supabase */
  uuid?: string;
  /** Zeitpunkt der letzten lokalen Änderung (ms) */
  updatedAt?: number;
  /** 1 = lokale Änderung noch nicht hochgeladen */
  dirty?: 0 | 1;
}

/** Lokal gelöschte Weine, deren Löschung noch hochgeladen werden muss */
export interface PendingDelete {
  uuid: string;
}

// Ohne Dexies Zwischenspeicher: Er zeigte gelöschte Weine bis zum Neuladen weiter an.
const db = new Dexie('WineGuideDB', { cache: 'disabled' }) as Dexie & {
  wines: EntityTable<Wine, 'id'>;
  pendingDeletes: EntityTable<PendingDelete, 'uuid'>;
};

db.version(1).stores({
  wines: '++id, name, farbe, land, rebsorte, winzer, noteKirsten, noteTorsten, createdAt'
});

db.version(2).stores({
  wines: '++id, name, farbe, land, anbaugebiet, rebsorte, winzer, noteKirsten, noteTorsten, createdAt'
});

db.version(3).stores({
  wines: '++id, name, farbe, land, anbaugebiet, rebsorte, winzer, noteKirsten, noteTorsten, createdAt'
});

db.version(4).stores({
  wines: '++id, &uuid, dirty, name, farbe, land, anbaugebiet, rebsorte, winzer, noteKirsten, noteTorsten, createdAt',
  pendingDeletes: 'uuid',
}).upgrade(tx =>
  // Alle vorhandenen Weine bekommen eine feste ID und werden zum Hochladen vorgemerkt
  tx.table('wines').toCollection().modify((w: Wine) => {
    if (!w.uuid) w.uuid = crypto.randomUUID();
    if (!w.updatedAt) w.updatedAt = w.createdAt || Date.now();
    w.dirty = 1;
  })
);

db.version(5).stores({
  wines: '++id, &uuid, dirty, name, farbe, land, anbaugebiet, rebsorte, *rebsorten, winzer, noteKirsten, noteTorsten, createdAt',
  pendingDeletes: 'uuid',
}).upgrade(tx =>
  // Rebsorten als Liste anlegen. Nur lokal: Die App liest das alte Format weiterhin,
  // daher müssen nicht alle Weine (samt Fotos) neu hochgeladen werden.
  tx.table('wines').toCollection().modify((w: Wine) => {
    if (!w.rebsorten && w.rebsorte) w.rebsorten = splitRebsorten(w.rebsorte);
  })
);

export { db };
