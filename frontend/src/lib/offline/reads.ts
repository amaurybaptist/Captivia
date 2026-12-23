/**
 * Lecture hors ligne : conserve les réponses GET utiles (liste blanche `policy.ts`) et les rend quand
 * l'API ne répond pas. Branché dans `safeFetch` (lib/api), donc commun au site et à l'app native.
 *
 * Cloisonnement : la clé porte l'identifiant du compte lu dans le jeton de la requête ; rien n'est lu
 * ni écrit si la session en cours n'est plus celle de ce compte.
 */
import { API_URL } from '../config';
import { dayInZone, deviceTimeZone } from '../zoned-time';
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
/** Jours lus quand la requête ne donne pas de fin (docs/AGENDA-ET-RAPPELS.md). */
const DEFAULT_DAYS = 30;
const dayNumber = (day: string | null | undefined) => (day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) / DAY_MS : NaN);
const dayOf = (value: number) => new Date(value * DAY_MS).toISOString().slice(0, 10);

interface HeldAgenda {
  from?: string;
  to?: string;
  today?: string;
  timeZone?: string;
  items?: { day?: string; status?: string }[];
  missed?: unknown[];
}

/** Ce qui change le contenu d'un agenda, période et langue mises à part. */
function agendaKind(search: string): string {
  const params = new URLSearchParams(search);
  for (const name of ['from', 'to', 'locale']) params.delete(name);
  params.sort();
  return params.toString();
}

function currentDay(timeZone: string | undefined): string {
  try {
    return dayInZone(new Date(), timeZone ?? deviceTimeZone() ?? 'UTC');
  } catch {
    return dayInZone(new Date(), 'UTC');
  }
}

/**
 * L'agenda se demande par période, souvent relative à aujourd'hui : l'adresse change chaque jour. La
 * copie qui couvre le plus de la période (la moitié au moins) sert, réduite aux jours demandés et
 * remise à la date du jour : ce qui restait à faire la veille passe dans les soins oubliés.
 */
export function closestAgenda(entries: StoredRead[], search: string): (StoredRead & { until: string | null }) | null {
  const wanted = new URLSearchParams(search);
  const kind = agendaKind(search);
  let best: { entry: StoredRead; data: HeldAgenda; days: number; from: number; to: number; heldTo: number; today: string } | null = null;
  for (const entry of entries) {
    if (agendaKind(entry.search) !== kind) continue;
    let data: HeldAgenda;
    try {
      data = JSON.parse(entry.body) as HeldAgenda;
    } catch {
      continue;
    }
    if (!data || !Array.isArray(data.items)) continue;
    const today = currentDay(data.timeZone);
    const from = dayNumber(wanted.get('from') ?? today);
    const to = wanted.has('to') ? dayNumber(wanted.get('to')) : from + DEFAULT_DAYS - 1;
    const held = new URLSearchParams(entry.search);
    const heldTo = dayNumber(data.to ?? held.get('to'));
    const days = Math.min(to, heldTo) - Math.max(from, dayNumber(data.from ?? held.get('from'))) + 1;
    if (!(days >= (to - from + 1) / 2)) continue;
    if (!best || days > best.days || (days === best.days && entry.savedAt > best.entry.savedAt)) best = { entry, data, days, from, to, heldTo, today };
  }
  if (!best) return null;
  const { entry, data, from, to, heldTo, today } = best;
  const items = data.items!.filter((item) => dayNumber(item.day) >= from && dayNumber(item.day) <= to);
  const late = data.items!.filter((item) => item.status === 'pending' && data.today && item.day && item.day >= data.today && item.day < today);
  const body = JSON.stringify({
    ...data,
    from: dayOf(from),
    to: dayOf(to),
    today,
    items,
    ...(data.missed ? { missed: [...data.missed, ...late] } : {}),
  });
  return { ...entry, body, until: heldTo < to ? dayOf(heldTo) : null };
}

/** Réponse trop lourde à garder : ses photos (data URL) partent, le carnet reste lisible. */
function withoutPhotos(body: string): string {
  const inline = (value: unknown) => typeof value === 'string' && value.startsWith('data:');
  return JSON.stringify(JSON.parse(body, (_, value: unknown) => (Array.isArray(value) ? value.filter((item) => !inline(item) && item !== null) : inline(value) ? null : value)));
}

/** Marque une réponse venue de l'appareil : elle ne prouve rien sur l'état actuel du serveur. */
export const SAVED_COPY_HEADER = 'X-Captivia-Saved-At';

function toResponse(entry: StoredRead & { until?: string | null }): Response {
  noteServedFromStore(entry.savedAt, entry.until ?? null);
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
      let entry: StoredRead | null | undefined;
      if (pathname === '/users/me/agenda') {
        entry = closestAgenda((await store.siblings(owner, pathname)).filter((held) => usable(held, minSavedAt)), search);
      } else {
        entry = await store.get(key);
        if (!usable(entry, minSavedAt)) entry = null;
      }
      return entry && allowed() ? toResponse(entry) : null;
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
