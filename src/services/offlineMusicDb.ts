export interface OfflineTrack {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  mimeType: string;
  blob: Blob;
  builtIn?: boolean;
  addedAt: number;
}

const DB_NAME = 'nexus_offline_music_db';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function createSynthesizedWavBlob(frequencies: number[], durationSec: number): Blob {
  const sampleRate = 22050;
  const numSamples = sampleRate * durationSec;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    const env = Math.min(1, t * 2) * Math.min(1, (durationSec - t) * 2);
    const pulse = 0.65 + 0.35 * Math.sin(2 * Math.PI * 0.25 * t);
    let sample = 0;
    for (let f = 0; f < frequencies.length; f += 1) {
      sample += Math.sin(2 * Math.PI * frequencies[f] * t) / frequencies.length;
    }
    const intSample = Math.max(-1, Math.min(1, sample * 0.28 * env * pulse)) * 32767;
    view.setInt16(44 + i * 2, intSample, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export async function ensureSeedTracksAndList(): Promise<OfflineTrack[]> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return [];
  const db = await openDb();
  const existing = await new Promise<OfflineTrack[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as OfflineTrack[]) || []);
    req.onerror = () => reject(req.error);
  });

  if (existing.length === 0) {
    const seeds: OfflineTrack[] = [
      {
        id: 'seed-focus-aurora',
        title: 'Aurora Enfoque (Offline)',
        artist: 'Nexus Audio Local',
        durationSec: 24,
        mimeType: 'audio/wav',
        blob: createSynthesizedWavBlob([220, 277.18, 329.63, 440], 24),
        builtIn: true,
        addedAt: Date.now() - 2000,
      },
      {
        id: 'seed-night-calm',
        title: 'Calma Nocturna (Offline)',
        artist: 'Nexus Audio Local',
        durationSec: 24,
        mimeType: 'audio/wav',
        blob: createSynthesizedWavBlob([174.61, 220, 261.63, 349.23], 24),
        builtIn: true,
        addedAt: Date.now() - 1000,
      },
    ];

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      seeds.forEach((s) => store.put(s));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return seeds;
  }

  return existing.sort((a, b) => b.addedAt - a.addedAt);
}

export async function addLocalAudioFiles(files: FileList): Promise<OfflineTrack[]> {
  const db = await openDb();
  const added: OfflineTrack[] = [];

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
    const track: OfflineTrack = {
      id: `local-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      artist: 'Descargada en dispositivo',
      durationSec: 0,
      mimeType: file.type || 'audio/mpeg',
      blob: file,
      builtIn: false,
      addedAt: Date.now() + i,
    };
    added.push(track);
  }

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    added.forEach((t) => store.put(t));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return ensureSeedTracksAndList();
}

export async function removeOfflineTrack(id: string): Promise<OfflineTrack[]> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return ensureSeedTracksAndList();
}
