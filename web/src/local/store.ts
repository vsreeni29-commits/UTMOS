/**
 * Browser storage for the browser-only build: the whole workspace is one IndexedDB record.
 *
 * Every API call runs as a transaction: read the record, apply the server's route logic,
 * write it back only if the call succeeded. A Web Lock serialises transactions across tabs,
 * so two open tabs never overwrite each other's changes.
 */
import type { Workspace } from '@utmos/shared';

const DB_NAME = 'utmos';
const STORE = 'workspace';
const KEY = 'current';

export interface Tx {
  ws: Workspace | null;
  dirty: boolean;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser has no IndexedDB storage, so UTMOS cannot save your work here.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error(`UTMOS cannot open its storage in this browser: ${req.error?.message ?? 'unknown error'}.`));
    req.onblocked = () => reject(new Error('UTMOS storage is blocked by another open tab. Close other UTMOS tabs and reload.'));
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('Storage request failed.'));
  });
}

async function readRecord(): Promise<Workspace | null> {
  const db = await openDb();
  const value = await request(db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY));
  return (value as Workspace | undefined) ?? null;
}

async function writeRecord(ws: Workspace | null): Promise<void> {
  const db = await openDb();
  const t = db.transaction(STORE, 'readwrite');
  const s = t.objectStore(STORE);
  if (ws) s.put(ws, KEY);
  else s.delete(KEY);
  await new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error('Saving failed.'));
    t.onabort = () =>
      reject(t.error?.name === 'QuotaExceededError' ? new Error('This browser is out of storage space for UTMOS. Export your workspace, then free some space.') : t.error ?? new Error('Saving was aborted.'));
  });
}

// Fallback for browsers without the Web Locks API: serialise within this tab.
let chain: Promise<unknown> = Promise.resolve();

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (locks?.request) return locks.request('utmos-workspace', fn) as Promise<T>;
  const next = chain.then(fn, fn);
  chain = next.catch(() => undefined);
  return next;
}

export function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withLock(async () => {
    const tx: Tx = { ws: await readRecord(), dirty: false };
    const out = await fn(tx);
    if (tx.dirty) await writeRecord(tx.ws);
    return out;
  });
}

export async function hasWorkspace(): Promise<boolean> {
  return (await readRecord()) !== null;
}

/** Ask the browser not to evict UTMOS data under storage pressure. Harmless if refused. */
export function requestPersistence(): void {
  void navigator.storage?.persist?.().catch(() => undefined);
}
