export interface RecentMediaRecord {
  id: string;
  name: string;
  type: string;
  blob: Blob;
  createdAt: number;
  durationSeconds?: number;
}

const DB_NAME = 'bisho_media_studio_db';
const DB_VERSION = 1;
const STORE_NAME = 'recent_media';
const MAX_RECENT_ITEMS = 36;

function openStudioDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadRecentMedia(): Promise<RecentMediaRecord[]> {
  const db = await openStudioDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as RecentMediaRecord[]) || [];
        rows.sort((a, b) => b.createdAt - a.createdAt);
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveRecentMediaFiles(
  entries: Array<{ file: File; durationSeconds?: number }>
): Promise<RecentMediaRecord[]> {
  const now = Date.now();
  const records: RecentMediaRecord[] = entries.map((entry, idx) => ({
    id: `recent_${now}_${idx}_${Math.random().toString(36).slice(2, 8)}`,
    name: entry.file.name || `media_${now}_${idx}`,
    type: entry.file.type || 'application/octet-stream',
    blob: entry.file,
    createdAt: now + (entries.length - idx),
    durationSeconds: entry.durationSeconds,
  }));

  const db = await openStudioDb();
  if (!db) return records;

  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const rec of records) {
        try {
          store.put(rec);
        } catch {
          // Ignore quota errors on individual large files
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });

    // Trim oldest items if exceeding MAX_RECENT_ITEMS
    const all = await loadRecentMedia();
    if (all.length > MAX_RECENT_ITEMS) {
      const toDelete = all.slice(MAX_RECENT_ITEMS);
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const item of toDelete) {
          store.delete(item.id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // Graceful fallback if IndexedDB write fails
  }

  return records;
}

export async function removeRecentMediaItem(id: string): Promise<void> {
  const db = await openStudioDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
