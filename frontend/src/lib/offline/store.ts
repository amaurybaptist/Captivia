/** Stockage des lectures hors ligne dans IndexedDB. Aucune erreur ne remonte : sans stockage, l'app marche en ligne. */

export interface StoredRead {
  key: string;
  /** Identifiant du compte, ou `SHARED_OWNER`. */
  owner: string;
  pathname: string;
  search: string;
  /** Corps JSON brut de la réponse. */
  body: string;
  savedAt: number;
}

export interface ReadStore {
  get(key: string): Promise<StoredRead | undefined>;
  /** Toutes les périodes conservées d'une même route (agenda). */
  siblings(owner: string, pathname: string): Promise<StoredRead[]>;
  /** `allowed` est relu juste avant l'écriture : une déconnexion entre-temps l'annule. */
  put(entry: StoredRead, allowed: () => boolean): Promise<void>;
  /** Efface tout, sauf les entrées des propriétaires cités. `false` si l'effacement n'a pas abouti. */
  forget(keep: string[]): Promise<boolean>;
}

export const SHARED_OWNER = 'shared';
export const MAX_READS = 160;
export const MAX_BODY_LENGTH = 5_000_000;
export const MAX_AGE_MS = 30 * 86_400_000;

const DB_NAME = 'captivia-offline';
const STORE = 'reads';

let opening: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  opening ??= new Promise<IDBDatabase | null>((settle) => {
    const resolve = (db: IDBDatabase | null) => {
      // Un échec n'est pas définitif : l'effacement d'une déconnexion doit pouvoir réessayer.
      if (!db) opening = null;
      settle(db);
    };
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const reads = request.result.createObjectStore(STORE, { keyPath: 'key' });
        reads.createIndex('route', ['owner', 'pathname']);
        reads.createIndex('savedAt', 'savedAt');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        db.onclose = () => {
          opening = null;
        };
        resolve(db);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

/** Rend `undefined` si la transaction n'a pas abouti. */
async function run<T>(mode: IDBTransactionMode, work: (reads: IDBObjectStore, done: (value: T) => void) => void): Promise<T | undefined> {
  const db = await openDatabase();
  if (!db) return undefined;
  return new Promise<T | undefined>((resolve) => {
    let result: T | undefined;
    try {
      const transaction = db.transaction(STORE, mode);
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => resolve(undefined);
      transaction.onerror = () => resolve(undefined);
      work(transaction.objectStore(STORE), (value) => {
        result = value;
      });
    } catch {
      resolve(undefined);
    }
  });
}

/** Périmées, puis les plus anciennes au-delà du plafond. */
function prune(reads: IDBObjectStore, now: number) {
  reads.index('savedAt').openKeyCursor(IDBKeyRange.upperBound(now - MAX_AGE_MS)).onsuccess = (event) => {
    const cursor = (event.target as IDBRequest<IDBCursor | null>).result;
    if (!cursor) return;
    reads.delete(cursor.primaryKey);
    cursor.continue();
  };
  const count = reads.count();
  count.onsuccess = () => {
    let excess = count.result - MAX_READS;
    if (excess <= 0) return;
    reads.index('savedAt').openKeyCursor().onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursor | null>).result;
      if (!cursor || excess-- <= 0) return;
      reads.delete(cursor.primaryKey);
      cursor.continue();
    };
  };
}

export const indexedDbStore: ReadStore = {
  get: (key) =>
    run<StoredRead | undefined>('readonly', (reads, done) => {
      const request = reads.get(key);
      request.onsuccess = () => done(request.result as StoredRead | undefined);
    }),
  siblings: async (owner, pathname) =>
    (await run<StoredRead[]>('readonly', (reads, done) => {
      const request = reads.index('route').getAll([owner, pathname]);
      request.onsuccess = () => done(request.result as StoredRead[]);
    })) ?? [],
  put: async (entry, allowed) => {
    await openDatabase();
    await run<void>('readwrite', (reads) => {
      if (!allowed()) return;
      reads.put(entry);
      prune(reads, entry.savedAt);
    });
  },
  forget: async (keep) =>
    (await run<boolean>('readwrite', (reads, done) => {
      done(true);
      if (keep.length === 0) {
        reads.clear();
        return;
      }
      reads.openCursor().onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!cursor) return;
        if (!keep.includes((cursor.value as StoredRead).owner)) cursor.delete();
        cursor.continue();
      };
    })) === true,
};
