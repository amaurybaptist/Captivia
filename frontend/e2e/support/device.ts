import type { Page } from '@playwright/test';

/**
 * Tout ce qu'un site peut laisser lire sur l'appareil : localStorage, sessionStorage, chaque base
 * IndexedDB, chaque cache (adresses et contenus). Le cache HTTP n'est pas lisible d'ici : les
 * requêtes d'un compte n'y entrent pas (`cache: 'no-store'`, src/lib/__tests__/api.test.ts).
 */
export async function deviceContent(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const out: string[] = [];
    for (const storage of [localStorage, sessionStorage]) {
      for (const key of Object.keys(storage)) out.push(`${key}=${storage.getItem(key)}`);
    }
    const done = <T,>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    for (const { name } of await indexedDB.databases()) {
      if (!name) continue;
      const db = await done(indexedDB.open(name));
      for (const store of Array.from(db.objectStoreNames)) {
        out.push(JSON.stringify(await done(db.transaction(store).objectStore(store).getAll())));
      }
      db.close();
    }
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        out.push(request.url);
        // Les fichiers de l'app sont publics : seules les pages et les données sont relues.
        if (!request.url.includes('/_next/static/')) out.push((await (await cache.match(request, { ignoreVary: true }))?.text()) ?? '');
      }
    }
    return out.join('\n');
  });
}
