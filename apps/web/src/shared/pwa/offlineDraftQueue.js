// ============================================================================
// Offline Trade Draft Queue (IndexedDB with automatic localStorage fallback)
// Queues quick mobile trade captures offline and syncs automatically when online.
// ============================================================================

const DB_NAME = 'mavrix_field_companion';
const STORE_NAME = 'offline_trade_drafts';
const FALLBACK_KEY = 'mavrix:offline_trade_drafts:v1';

function hasIndexedDb() {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDraftDb() {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'localId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function readFallback() {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    return Array.isArray(JSON.parse(raw)) ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeFallback(list) {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota
  }
}

export async function listOfflineTradeDrafts() {
  if (!hasIndexedDb()) return readFallback();
  try {
    const db = await openDraftDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return readFallback();
  }
}

export async function saveOfflineTradeDraft(draft) {
  const item = {
    ...draft,
    localId: draft.localId || `draft_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    queuedAt: draft.queuedAt || new Date().toISOString(),
  };

  if (!hasIndexedDb()) {
    const cur = readFallback().filter((d) => d.localId !== item.localId);
    cur.push(item);
    writeFallback(cur);
    return item;
  }

  try {
    const db = await openDraftDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return item;
  } catch {
    const cur = readFallback().filter((d) => d.localId !== item.localId);
    cur.push(item);
    writeFallback(cur);
    return item;
  }
}

export async function removeOfflineTradeDraft(localId) {
  if (!hasIndexedDb()) {
    writeFallback(readFallback().filter((d) => d.localId !== localId));
    return;
  }
  try {
    const db = await openDraftDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(localId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    writeFallback(readFallback().filter((d) => d.localId !== localId));
  }
}

export async function syncOfflineTradeDrafts(submitFn) {
  const drafts = await listOfflineTradeDrafts();
  if (!drafts.length || typeof submitFn !== 'function') {
    return { synced: 0, failed: 0, remaining: drafts.length };
  }

  let synced = 0;
  let failed = 0;

  for (const draft of drafts) {
    try {
      const { localId, queuedAt: _q, ...payload } = draft;
      await submitFn(payload);
      await removeOfflineTradeDraft(localId);
      synced += 1;
    } catch {
      failed += 1;
    }
  }

  const remaining = (await listOfflineTradeDrafts()).length;
  return { synced, failed, remaining };
}
