/**
 * Lecture hors ligne : conserve les réponses GET utiles (liste blanche `policy.ts`) et les rend quand
 * l'API ne répond pas. Branché dans `safeFetch` (lib/api), donc commun au site et à l'app native.
 *
 * Cloisonnement : la clé porte l'identifiant du compte lu dans le jeton de la requête ; rien n'est lu
 * ni écrit si la session en cours n'est plus celle de ce compte.
 */
import { API_URL } from '../config';
import { jwtSubject, readStorage, removeStorage, TOKEN_KEY, writeStorage } from '../session';
import { readTarget, type ReadTarget } from './policy';
import { noteServedFromStore } from './status';
import { MAX_AGE_MS, MAX_BODY_LENGTH, SHARED_OWNER, indexedDbStore, type ReadStore, type StoredRead } from './store';

export interface OfflineRead {
  remember(body: string): Promise<void>;
  /** Réponse conservée, ou `null`. `minSavedAt` : ignore une copie antérieure à cet instant. */
  recall(minSavedAt?: number): Promise<Response | null>;
}

let store: ReadStore = indexedDbStore;
let available = () => typeof indexedDB !== 'undefined' && typeof Response !== 'undefined';

/** Posée avant la première écriture d'un compte, retirée quand tout est effacé (`forgetLeftovers`). */
const HELD_KEY = 'captivia.offlineHeld';

const currentAccount = () => {
  const token = readStorage(TOKEN_KEY);
  return token ? jwtSubject(token) : null;
};

const usable = (entry: StoredRead | undefined, minSavedAt: number): entry is StoredRead =>
  entry !== undefined && entry.savedAt >= minSavedAt && Date.now() - entry.savedAt <= MAX_AGE_MS;

const DAY_MS = 86_400_000;
const dayNumber = (day: string | null) => (day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) / DAY_MS : NaN);

/**
 * L'agenda se demande par période relative à aujourd'hui : l'adresse change chaque jour. À défaut de
 * la période exacte, celle qui en couvre le plus (la moitié au moins), réduite aux jours demandés.
 */
export function closestAgenda(entries: StoredRead[], search: string): StoredRead | null {
  const wanted = new URLSearchParams(search);
  const from = dayNumber(wanted.get('from'));
  const to = dayNumber(wanted.get('to'));
  if (!(to >= from)) return null;
  let best: { entry: StoredRead; days: number } | null = null;
  for (const entry of entries) {
    const held = new URLSearchParams(entry.search);
    const days = Math.min(to, dayNumber(held.get('to'))) - Math.max(from, dayNumber(held.get('from'))) + 1;
    if (!(days >= (to - from + 1) / 2)) continue;
    if (!best || days > best.days || (days === best.days && entry.savedAt > best.entry.savedAt)) best = { entry, days };
  }
  if (!best) return null;
  try {
    const data = JSON.parse(best.entry.body) as { items?: { day?: string }[] };
    if (!Array.isArray(data.items)) return null;
    const items = data.items.filter((item) => {
      const day = dayNumber(item.day ?? null);
      return day >= from && day <= to;
    });
    return { ...best.entry, body: JSON.stringify({ ...data, from: wanted.get('from'), to: wanted.get('to'), items }) };
  } catch {
    return null;
  }
}

/** Réponse trop lourde à garder : ses photos (data URL) partent, le carnet reste lisible. */
function withoutPhotos(body: string): string {
  const inline = (value: unknown) => typeof value === 'string' && value.startsWith('data:');
  return JSON.stringify(JSON.parse(body, (_, value: unknown) => (Array.isArray(value) ? value.filter((item) => !inline(item) && item !== null) : inline(value) ? null : value)));
}

/** Marque une réponse venue de l'appareil : elle ne prouve rien sur l'état actuel du serveur. */
export const SAVED_COPY_HEADER = 'X-Captivia-Saved-At';

function toResponse(entry: StoredRead, search: string): Response {
  const [held, wanted] = [entry.search, search].map((query) => new URLSearchParams(query).get('to'));
  noteServedFromStore(entry.savedAt, held && wanted && held < wanted ? held : null);
  return new Response(entry.body, { status: 200, headers: { 'Content-Type': 'application/json', [SAVED_COPY_HEADER]: String(entry.savedAt) } });
}

/** Lecture conservable correspondant à la requête, ou `null` (écriture, route hors liste, pas de stockage). */
export function offlineRead(url: string, method: string | undefined, bearer: string | undefined): OfflineRead | null {
  if (!available()) return null;
  const target: ReadTarget | null = readTarget(url, API_URL, method, bearer !== undefined);
  if (!target) return null;
  const owner = target.scope === 'shared' ? SHARED_OWNER : jwtSubject(bearer!);
  if (!owner) return null;
  const { pathname, search } = target;
  const key = [owner, pathname, search].join(' ');
  const allowed = () => owner === SHARED_OWNER || currentAccount() === owner;

  return {
    async remember(received) {
      try {
        const body = received.length > MAX_BODY_LENGTH ? withoutPhotos(received) : received;
        if (body.length === 0 || body.length > MAX_BODY_LENGTH) return;
        JSON.parse(body);
        if (owner !== SHARED_OWNER && allowed() && readStorage(HELD_KEY) === null) writeStorage(HELD_KEY, '1');
        await store.put({ key, owner, pathname, search, body, savedAt: Date.now() }, allowed);
      } catch {
        // Corps non JSON : rien à conserver.
      }
    },
    async recall(minSavedAt = 0) {
      if (!allowed()) return null;
      const exact = await store.get(key);
      let entry = usable(exact, minSavedAt) ? exact : null;
      if (!entry && pathname === '/users/me/agenda') {
        entry = closestAgenda((await store.siblings(owner, pathname)).filter((held) => usable(held, minSavedAt)), search);
      }
      return entry && allowed() ? toResponse(entry, search) : null;
    },
  };
}

/** Préfixe des pages conservées par le service worker (public/sw.js). */
const PAGE_CACHE_PREFIX = 'captivia-pages-';

/** Les pages ne contiennent rien de personnel, mais leurs adresses citent les animaux et les espèces lues. */
async function forgetPages() {
  if (typeof caches === 'undefined') return;
  // Une page que le service worker est en train de garder ne doit pas revenir après l'effacement.
  navigator.serviceWorker?.controller?.postMessage({ type: 'captivia:forget-pages' });
  for (const name of await caches.keys()) {
    if (!name.startsWith(PAGE_CACHE_PREFIX)) continue;
    const pages = await caches.open(name);
    for (const request of await pages.keys()) {
      if (!new URL(request.url).pathname.endsWith('/hors-ligne')) await pages.delete(request, { ignoreVary: true });
    }
  }
}

/**
 * Efface les données conservées sur l'appareil. Sans argument (déconnexion, session perdue) : tout.
 * Avec un compte (connexion, reprise de session) : tout ce qui n'est pas à lui.
 */
export async function forgetOfflineData(keepAccount?: string): Promise<void> {
  try {
    const done = !available() || (await store.forget(keepAccount ? [keepAccount, SHARED_OWNER] : []));
    if (keepAccount) return;
    await forgetPages();
    if (done && currentAccount() === null) removeStorage(HELD_KEY);
  } catch {
    // Effacement incomplet : `forgetLeftovers` le reprend au prochain lancement.
  }
}

/** Au lancement sans session : finit un effacement interrompu (onglet fermé, base occupée). */
export async function forgetLeftovers(): Promise<void> {
  if (readStorage(HELD_KEY) !== null) await forgetOfflineData();
}

/** Tests uniquement : remplace IndexedDB (absent de jsdom). */
export function setReadStoreForTests(next: ReadStore | null) {
  store = next ?? indexedDbStore;
  available = next ? () => true : () => typeof indexedDB !== 'undefined' && typeof Response !== 'undefined';
}
