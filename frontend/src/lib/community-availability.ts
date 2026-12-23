/**
 * Ouverture du volet communautaire : drapeau de build et sonde de l'API. À part de `community.ts`,
 * parce que l'en-tête et la navigation de toutes les pages le lisent : ils n'ont pas à télécharger
 * le reste du volet (types, erreurs, appels). `community.ts` réexporte tout.
 */
import { API_URL } from './config';
import { COMMUNITY_BUILD_FLAG } from './community-flag';
import { isJwtExpired, readStorage, TOKEN_KEY } from './session';

// ---------------------------------------------------------------------------------------------
// Ouverture du volet : drapeau de build + détection par l'API
// ---------------------------------------------------------------------------------------------

export { COMMUNITY_BUILD_FLAG, parseCommunityFlag, type CommunityBuildFlag } from './community-flag';

export type CommunityAvailability = 'unknown' | 'available' | 'unavailable';

/**
 * Interprète la réponse de la sonde `GET /community/rules`, envoyée SANS session :
 *  - 404 : `COMMUNITY_ENABLED=false` côté serveur (premier garde, avant l'authentification) ;
 *  - 200, 401, 403 : les routes existent (401 = authentification exigée, donc volet actif) ;
 *  - autre (5xx, 429…) : on ne sait pas ; la destination reste « Bientôt », sans lien mort.
 */
export function availabilityFromStatus(status: number): CommunityAvailability {
  if (status === 404) return 'unavailable';
  if (status === 200 || status === 401 || status === 403) return 'available';
  return 'unknown';
}

const PROBE_TIMEOUT_MS = 8_000;
const AVAILABILITY_CACHE_KEY = 'captivia.community';
/**
 * Durée de validité du résultat de la sonde. Le navigateur journalise toujours la réponse 404
 * (volet fermé) ou 401 (sans session) dans la console : une ouverture est gardée 12 h dans ce
 * navigateur ; une fermeture est recontrôlée après une minute. Une page de
 * la communauté qui reçoit une réponse le corrige aussitôt (`markCommunity*`). En production,
 * `NEXT_PUBLIC_COMMUNITY_ENABLED=false` supprime toute sonde tant que le volet est fermé.
 */
export const AVAILABILITY_CACHE_TTL_MS = 12 * 3_600_000;
/** Une fermeture est recontrôlée rapidement pour rendre une nouvelle ouverture visible. */
export const UNAVAILABLE_CACHE_TTL_MS = 60_000;

/** Jeton encore valable de la session : la sonde y répond 200 au lieu d'un 401 en console. */
function freshToken(): string | null {
  const token = readStorage(TOKEN_KEY);
  return token && !isJwtExpired(token) ? token : null;
}

/** Sonde l'API (une requête hors de `lib/api` : jamais de déconnexion ni de rafraîchissement). */
export async function probeCommunity(
  fetchImpl: typeof fetch = fetch,
  apiUrl: string = API_URL,
  token: string | null = null,
): Promise<CommunityAvailability> {
  try {
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(PROBE_TIMEOUT_MS) : undefined;
    const response = await fetchImpl(`${apiUrl}/community/rules`, {
      method: 'GET',
      signal,
      credentials: 'omit',
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    });
    return availabilityFromStatus(response.status);
  } catch {
    return 'unknown';
  }
}

function readCachedAvailability(now: number = Date.now()): CommunityAvailability {
  try {
    const raw = localStorage.getItem(AVAILABILITY_CACHE_KEY);
    const cached = raw ? (JSON.parse(raw) as { value?: unknown; at?: unknown }) : null;
    const ttl = cached?.value === 'unavailable' ? UNAVAILABLE_CACHE_TTL_MS : AVAILABILITY_CACHE_TTL_MS;
    if (!cached || typeof cached.at !== 'number' || now - cached.at >= ttl || cached.at > now) {
      return 'unknown';
    }
    return cached.value === 'available' || cached.value === 'unavailable' ? cached.value : 'unknown';
  } catch {
    return 'unknown';
  }
}

function writeCachedAvailability(value: CommunityAvailability) {
  try {
    if (value === 'unknown') localStorage.removeItem(AVAILABILITY_CACHE_KEY);
    else localStorage.setItem(AVAILABILITY_CACHE_KEY, JSON.stringify({ value, at: Date.now() }));
  } catch {
    // stockage indisponible : la sonde sera relancée au prochain chargement
  }
}

/** Magasin partagé ; une fermeture est recontrôlée pendant que l'application est visible. */
let availability: CommunityAvailability | null = null;
let probing: Promise<void> | null = null;
const listeners = new Set<() => void>();
const followers = new Set<() => void>();
let recheckTimer: ReturnType<typeof setInterval> | null = null;

function recheckAvailability() {
  if (document.visibilityState === 'hidden' || COMMUNITY_BUILD_FLAG === 'off') return;
  if (availability !== 'available' && readCachedAvailability() === 'unknown') {
    availability = null;
    ensureCommunityProbe();
  }
}

function setAvailability(value: CommunityAvailability) {
  availability = value;
  writeCachedAvailability(value);
  [...listeners, ...followers].forEach((listener) => listener());
}

export function getCommunityAvailability(): CommunityAvailability {
  if (COMMUNITY_BUILD_FLAG === 'off') return 'unavailable';
  if (availability === null) availability = readCachedAvailability();
  return availability;
}

/** Lance la sonde si le résultat n'est pas connu (idempotent). */
export function ensureCommunityProbe(): void {
  if (COMMUNITY_BUILD_FLAG === 'off' || probing) return;
  if (getCommunityAvailability() !== 'unknown') return;
  probing = probeCommunity(fetch, API_URL, freshToken()).then((value) => {
    probing = null;
    setAvailability(value);
  });
}

export function subscribeCommunityAvailability(listener: () => void): () => void {
  listeners.add(listener);
  ensureCommunityProbe();
  if (!recheckTimer && typeof window !== 'undefined' && COMMUNITY_BUILD_FLAG !== 'off') {
    recheckTimer = setInterval(recheckAvailability, UNAVAILABLE_CACHE_TTL_MS);
    window.addEventListener('focus', recheckAvailability);
    document.addEventListener('visibilitychange', recheckAvailability);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && recheckTimer) {
      clearInterval(recheckTimer);
      recheckTimer = null;
      window.removeEventListener('focus', recheckAvailability);
      document.removeEventListener('visibilitychange', recheckAvailability);
    }
  };
}

/** Suit le résultat connu sans interroger l'API. */
export function followCommunityAvailability(listener: () => void): () => void {
  followers.add(listener);
  return () => {
    followers.delete(listener);
  };
}

/** Une page de la communauté a reçu un 404 « volet fermé » : on le mémorise pour la session. */
export function markCommunityUnavailable(): void {
  if (availability !== 'unavailable') setAvailability('unavailable');
}

/** Une route `/community/*` a répondu : le volet est ouvert (la destination devient un lien). */
export function markCommunityAvailable(): void {
  if (COMMUNITY_BUILD_FLAG !== 'off' && availability !== 'available') setAvailability('available');
}

/** Tests uniquement : remet le magasin à zéro. */
export function resetCommunityAvailabilityForTests(): void {
  if (recheckTimer) clearInterval(recheckTimer);
  recheckTimer = null;
  window.removeEventListener('focus', recheckAvailability);
  document.removeEventListener('visibilitychange', recheckAvailability);
  availability = null;
  probing = null;
  listeners.clear();
  followers.clear();
}
