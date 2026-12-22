import { API_URL } from './config';
import type { CarnetExport, CarnetHealthRecord } from './carnet';
import type { AuthPayload, SessionUser } from './guest';
import { deviceTimeZone } from './device';
import { refreshAccessToken } from './session';
import { notifyCareChanged, notifyCareScheduled } from './care-events';
import { offlineRead } from './offline/reads';
import { isOffline, noteLive, noteWriteRefused } from './offline/status';
import { GATEWAY_STATUSES, waitUntilAwake } from './wake';

const NETWORK_ERROR_MESSAGES = ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource'];

/** Message renvoyé quand le backend n’est pas joignable (à utiliser pour afficher une bannière au lieu de faire planter l’app). */
export function getApiBase(): string { return API_URL; }

export const BACKEND_UNAVAILABLE_MESSAGE =
  'Le service est momentanément indisponible. Réessayez dans quelques instants.';

function isNetworkError(err: unknown): boolean {
  return err instanceof TypeError && NETWORK_ERROR_MESSAGES.some((m) => (err as Error).message?.includes(m));
}

/**
 * L'appareil se sait sans réseau. Même message que `BACKEND_UNAVAILABLE_MESSAGE` : tout ce qui traite
 * déjà un service injoignable traite aussi ce cas ; `errorKey` choisit le texte plus précis.
 */
export class OfflineError extends Error {
  /** Écriture (rien n'est mis en attente), sinon lecture jamais conservée. */
  readonly write: boolean;
  /** Écriture partie juste avant la coupure : personne ne sait si le serveur l'a reçue. */
  readonly sent: boolean;

  constructor(write: boolean, sent = false) {
    super(BACKEND_UNAVAILABLE_MESSAGE);
    this.name = 'OfflineError';
    this.write = write;
    this.sent = sent;
  }
}

/** Indique si l’erreur correspond à un backend injoignable (pour affichage soft dans l’UI). */
export function isBackendUnavailable(err: unknown): boolean {
  return err instanceof Error && err.message === BACKEND_UNAVAILABLE_MESSAGE;
}

/** W0-06 — état du partage public (QR) d'un animal ; `url` est construite par le backend. */
export interface PublicLinkState {
  enabled: boolean;
  showHealth: boolean;
  slug: string | null;
  url: string | null;
}

/** W0-06 — profil public (liste blanche renvoyée par GET /public/animal/:slug). */
export interface PublicAnimalProfile {
  name: string;
  species: PublicSpecies | null;
  sex: string | null;
  birthYear: number | null;
  photo: string | null;
  /** Une photo existe mais a été laissée de côté (`photo: false`) : à demander ensuite. */
  photoLater?: boolean;
  /** Présent uniquement si le propriétaire a activé « Afficher les vaccins ». */
  vaccinations?: Array<{ name: string; date: string }>;
  /** Présent uniquement pendant un avis de recherche. */
  lost?: PublicLostNotice;
}

/** 401 : mot de passe redemandé (changement, suppression, nouvelle adresse) et refusé. */
export const INVALID_PASSWORD_CODE = 'INVALID_PASSWORD';

export interface PublicSpecies {
  /** Nom courant français. */
  commonName: string;
  scientificName: string;
  /** Groupe du catalogue (« mammifère », « reptile »…) : silhouette et libellé traduit. */
  category?: string | null;
  /** Animal courant (« dog », « snake »…) ; absent d'une API plus ancienne. */
  group?: string;
  /** Noms courants sourcés, par langue (hors français). */
  names?: Record<string, string>;
}

/** Contact choisi par le propriétaire et rendu public par un avis de recherche. */
export interface PublicContact {
  kind: 'phone' | 'email';
  value: string;
}

export interface PublicLostNotice {
  /** Jour de la disparition (AAAA-MM-JJ). */
  since: string;
  place: string | null;
  message: string | null;
  contact: PublicContact | null;
  distinctiveMarks: string | null;
  sterilized: boolean;
  /** Identification enregistrée ; le numéro n'est jamais publié. */
  identified: boolean;
  /** Un message « J'ai vu cet animal » peut arriver au propriétaire. */
  relay: boolean;
}

/** Avis de recherche vu par le propriétaire (GET / PUT / DELETE …/lost-notice). */
export interface LostNoticeState {
  active: boolean;
  /** Resté 90 jours sans réponse : plus public, gardé en brouillon. */
  lapsed: boolean;
  /** « Toujours perdu ? » est à demander. */
  askStillLost: boolean;
  /** Jour où l'avis quitte la page publique sans nouvelle confirmation (AAAA-MM-JJ). */
  onlineUntil: string | null;
  /** La page publique répond en ce moment. */
  online: boolean;
  slug: string | null;
  url: string | null;
  since: string | null;
  place: string | null;
  message: string | null;
  contact: PublicContact | null;
  distinctiveMarks: string | null;
  sterilized: boolean;
  identified: boolean;
  relay: boolean;
  /** Faux si le serveur n'envoie aucun e-mail : le message relayé n'est pas proposé. */
  relayOffered: boolean;
  species: PublicSpecies | null;
}

export interface LostNoticeInput {
  since: string;
  place?: string;
  message?: string;
  contact?: string;
  distinctiveMarks?: string;
}

const lostNoticeUrl = (animalId: string) => `${API_URL}/users/me/animals/${encodeURIComponent(animalId)}/lost-notice`;

/** Délai maximal d'une requête vers l'API (le navigateur n'en impose pas de raisonnable). */
const REQUEST_TIMEOUT_MS = 15_000;

/** Erreur HTTP renvoyée par l'API : `status` permet aux appelants de distinguer 401 / 403 / 404… */
export class ApiError extends Error {
  readonly status: number;
  /** Code machine renvoyé par l'API (ex. `GUEST_ACCOUNT`, `ANIMAL_LIMIT`, `EMAIL_NOT_VERIFIED`). */
  readonly code?: string;
  /** 429 : secondes à attendre, quand l'API les donne. */
  readonly retryAfter?: number;

  constructor(status: number, message: string, code?: string, retryAfter?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    if (code) this.code = code;
    if (retryAfter) this.retryAfter = retryAfter;
  }
}

export interface RequestOptions {
  /** Délai maximal en ms (15 s par défaut). */
  timeoutMs?: number;
  /**
   * Renouveler la session (puis émettre `auth:logout` si elle est perdue) sur une réponse 401. Par
   * défaut : uniquement si la requête porte un en-tête Authorization. Un 401 `INVALID_PASSWORD`
   * (mot de passe redemandé) ne touche jamais à la session. Jamais déclenché sur 403.
   */
  logoutOn401?: boolean;
  /** Écriture d'arrière-plan : son échec sans réseau n'est pas annoncé à l'écran. */
  quiet?: boolean;
}

function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

function hasAuthorization(init?: RequestInit): boolean {
  const headers = init?.headers;
  if (!headers) return false;
  if (typeof Headers !== 'undefined' && headers instanceof Headers) return headers.has('Authorization');
  if (Array.isArray(headers)) return headers.some(([k]) => k.toLowerCase() === 'authorization');
  return Object.keys(headers).some((k) => k.toLowerCase() === 'authorization');
}

function isTimeoutError(err: unknown): boolean {
  const name = typeof err === 'object' && err !== null ? (err as { name?: string }).name : undefined;
  return name === 'TimeoutError' || name === 'AbortError';
}

/** Session expirée / invalide : AuthContext écoute cet événement et vide la session. */
function notifyUnauthorized() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('auth:logout'));
  }
}

/**
 * Le 401 vise le mot de passe saisi, pas la session : l'API le dit par son code. Sans cette lecture,
 * « jeton expiré » et « mauvais mot de passe » se confondaient dans les deux sens.
 */
async function isPasswordRefusal(response: Response): Promise<boolean> {
  if (typeof response.clone !== 'function') return false;
  try {
    const body = (await response.clone().json()) as { code?: unknown } | null;
    return body?.code === INVALID_PASSWORD_CODE;
  } catch {
    return false;
  }
}

/** Jeton Bearer porté par la requête (pour savoir s'il a déjà été remplacé). */
function bearerOf(init?: RequestInit): string | undefined {
  const headers = init?.headers;
  if (!headers) return undefined;
  let value: string | null | undefined;
  if (typeof Headers !== 'undefined' && headers instanceof Headers) value = headers.get('Authorization');
  else if (Array.isArray(headers)) value = headers.find(([k]) => k.toLowerCase() === 'authorization')?.[1];
  else {
    const key = Object.keys(headers).find((k) => k.toLowerCase() === 'authorization');
    value = key ? (headers as Record<string, string>)[key] : undefined;
  }
  return value?.replace(/^Bearer\s+/i, '') || undefined;
}

/** Copie de `init` avec un nouvel en-tête Authorization (rejeu après rafraîchissement). */
function withBearer(init: RequestInit | undefined, token: string): RequestInit {
  const value = `Bearer ${token}`;
  const headers = init?.headers;
  let next: HeadersInit;
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    const copy = new Headers(headers);
    copy.set('Authorization', value);
    next = copy;
  } else if (Array.isArray(headers)) {
    next = [...headers.filter(([k]) => k.toLowerCase() !== 'authorization'), ['Authorization', value]];
  } else {
    const copy: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers ?? {})) {
      if (k.toLowerCase() !== 'authorization') copy[k] = v as string;
    }
    copy.Authorization = value;
    next = copy;
  }
  return { ...init, headers: next };
}

function isWrite(init?: RequestInit): boolean {
  return !['GET', 'HEAD'].includes((init?.method ?? 'GET').toUpperCase());
}

async function rawFetch(url: string, init: RequestInit | undefined, timeoutMs: number, quiet = false): Promise<Response> {
  // Réponse d'un compte : hors du cache HTTP du navigateur, que la déconnexion ne peut pas vider.
  const cache: RequestInit = !init?.cache && !isWrite(init) && hasAuthorization(init) ? { cache: 'no-store' } : {};
  const write = isWrite(init);
  // Refusée avant l'envoi : c'est ce qui permet d'affirmer que rien n'a été enregistré.
  if (write && isOffline()) {
    if (!quiet) noteWriteRefused();
    throw new OfflineError(true);
  }
  try {
    return await fetch(url, { ...init, ...cache, signal: init?.signal ?? timeoutSignal(timeoutMs) });
  } catch (err) {
    // Requête abandonnée par l'écran qui l'a lancée : ce n'est pas une panne.
    if (init?.signal?.aborted && (err as { name?: string }).name === 'AbortError') throw err;
    if (isNetworkError(err) || isTimeoutError(err)) {
      if (isOffline()) {
        if (write && !quiet) noteWriteRefused(true);
        throw new OfflineError(write, write);
      }
      const failure = new Error(BACKEND_UNAVAILABLE_MESSAGE);
      if (isTimeoutError(err)) timedOut.add(failure);
      throw failure;
    }
    throw err;
  }
}

/** Échecs dus au délai dépassé, les seuls qu'une API endormie explique (une connexion refusée reste un échec). */
const timedOut = new WeakSet<Error>();

/**
 * fetch + timeout + gestion des sessions (W1-01) : sur un 401 d'une requête authentifiée,
 * tente `/auth/refresh` (partagé entre requêtes concurrentes) puis rejoue la requête avec le
 * nouveau jeton. Si le jeton rejoué venait d'un autre onglet (`reused`) et qu'il est refusé à son
 * tour, un vrai refresh est tenté, une seule fois. Session révoquée → `auth:logout` ; refresh en
 * échec passager (réseau, 5xx) → `BACKEND_UNAVAILABLE_MESSAGE`, sans déconnexion.
 */
async function sessionFetch(url: string, init?: RequestInit, options: RequestOptions = {}): Promise<Response> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, logoutOn401, quiet } = options;
  const response = await rawFetch(url, init, timeoutMs, quiet);
  if (response.status !== 401 || !(logoutOn401 ?? hasAuthorization(init))) {
    return response;
  }
  if (await isPasswordRefusal(response)) return response;
  const failedToken = bearerOf(init);
  if (!failedToken) {
    notifyUnauthorized();
    return response;
  }
  let refreshed = await refreshAccessToken(failedToken);
  if (!refreshed.ok) return refreshFailed(refreshed.revoked, response);
  let retried = await rawFetch(url, withBearer(init, refreshed.accessToken), timeoutMs, quiet);
  if (retried.status === 401 && (await isPasswordRefusal(retried))) return retried;
  if (retried.status === 401 && refreshed.reused) {
    refreshed = await refreshAccessToken(refreshed.accessToken, { force: true });
    if (!refreshed.ok) return refreshFailed(refreshed.revoked, retried);
    retried = await rawFetch(url, withBearer(init, refreshed.accessToken), timeoutMs, quiet);
  }
  if (retried.status === 401 && !(await isPasswordRefusal(retried))) notifyUnauthorized();
  return retried;
}

function refreshFailed(revoked: boolean, response: Response): Response {
  if (!revoked) throw new Error(BACKEND_UNAVAILABLE_MESSAGE);
  notifyUnauthorized();
  return response;
}

/** Au-delà, une lecture sans réponse fait vérifier si l'API dort. */
const WAKE_CHECK_MS = 4_000;

/**
 * Une lecture, reprise une fois quand l'API se réveille (délai dépassé ou relais sans API). Une copie
 * gardée sur l'appareil (`held`) s'affiche sans attendre ; hors ligne, l'échec reste immédiat. Une
 * écriture n'est jamais rejouée : la première a pu arriver.
 */
async function awake(send: () => Promise<Response>, init: RequestInit | undefined, held?: () => Promise<unknown>): Promise<Response> {
  if (isWrite(init) || init?.signal) return send();
  const check = setTimeout(() => void waitForApi(1_000), WAKE_CHECK_MS);
  const woken = async () => !(await held?.()) && waitForApi(1_000);
  try {
    const response = await send();
    return GATEWAY_STATUSES.includes(response.status) && (await woken()) ? await send() : response;
  } catch (err) {
    if (err instanceof Error && timedOut.has(err) && (await woken())) return send();
    throw err;
  } finally {
    clearTimeout(check);
  }
}

/** Au-delà, une copie conservée s'affiche sans attendre la fin de la requête (API en veille, réseau faible). */
export const SLOW_READ_MS = 5_000;
/** Dernière écriture réussie : une copie plus ancienne ne remplace pas une réponse simplement lente. */
let lastWriteAt = 0;

/**
 * `sessionFetch`, avec la lecture hors ligne (docs/OFFLINE.md) : une réponse utile est conservée sur
 * l'appareil, et rendue si l'API ne répond pas. Réseau d'abord : la copie n'est jamais préférée à une
 * réponse, et une réponse 4xx reste une réponse. Les écritures ne sont ni conservées ni rejouées.
 */
async function safeFetch(url: string, init?: RequestInit, options: RequestOptions = {}): Promise<Response> {
  const read = offlineRead(url, init?.method, bearerOf(init));
  if (!read) {
    const response = await awake(() => sessionFetch(url, init, options), init);
    if (!GATEWAY_STATUSES.includes(response.status)) noteLive();
    if (response.ok && isWrite(init)) lastWriteAt = Date.now();
    return response;
  }

  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const live = (async () => {
    try {
      const response = await awake(() => sessionFetch(url, init, options), init, () => read.recall());
      if (GATEWAY_STATUSES.includes(response.status)) return (await read.recall()) ?? response;
      noteLive();
      if (response.status === 200 && typeof response.clone === 'function') {
        // Corps lu en entier avant de rendre la main : coupé en route, il ne vaut pas une réponse.
        const body = await response.clone().text().catch(() => null);
        if (body === null) throw new Error(BACKEND_UNAVAILABLE_MESSAGE);
        void read.remember(body);
      }
      return response;
    } catch (err) {
      const held = isBackendUnavailable(err) ? await read.recall() : null;
      if (held) return held;
      throw err;
    } finally {
      settled = true;
      clearTimeout(timer);
    }
  })();
  const slow = new Promise<Response>((resolve) => {
    timer = setTimeout(async () => {
      if (settled) return;
      const held = await read.recall(lastWriteAt);
      if (held) resolve(held);
    }, SLOW_READ_MS);
  });
  return Promise.race([live, slow]);
}

/**
 * `fetch` authentifié avec timeout, rafraîchissement du jeton puis rejeu sur 401 (voir
 * `safeFetch`). À utiliser pour tout appel `Authorization: Bearer …` hors de l'objet `api`.
 * Lève `BACKEND_UNAVAILABLE_MESSAGE` si le backend est injoignable.
 */
export function authFetch(url: string, init?: RequestInit, options?: RequestOptions): Promise<Response> {
  return safeFetch(url, init, options);
}

async function readJson(response: Response, write: boolean): Promise<unknown> {
  try {
    return await response.json();
  } catch (err) {
    // Lecture coupée en route : une erreur, pas une réponse vide (« aucun animal »).
    if (!write && (isNetworkError(err) || isTimeoutError(err))) throw new Error(BACKEND_UNAVAILABLE_MESSAGE);
    return {};
  }
}

function errorMessage(data: unknown, response: Response): string {
  const raw = (data as { message?: unknown } | null)?.message;
  if (Array.isArray(raw) && raw.length > 0) return raw.map(String).join(' ; ');
  if (typeof raw === 'string' && raw) return raw;
  return response.statusText || `Erreur ${response.status}`;
}

/**
 * Point d'entrée unique des appels JSON : vérifie `res.ok`, applique le timeout de 15 s, lève
 * `ApiError {status, message}` et signale les sessions expirées (401 authentifié -> `auth:logout`).
 * Un corps vide ou non JSON sur une réponse OK donne `{}`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- conserve les signatures exportées (réponses non typées)
export async function request<T = any>(url: string, init?: RequestInit, options?: RequestOptions): Promise<T> {
  const response = await safeFetch(url, init, options);
  const data = await readJson(response, isWrite(init));
  if (!response.ok) {
    const { code, retryAfter } = (data ?? {}) as { code?: unknown; retryAfter?: unknown };
    throw new ApiError(
      response.status,
      errorMessage(data, response),
      typeof code === 'string' ? code : undefined,
      typeof retryAfter === 'number' ? retryAfter : undefined,
    );
  }
  return data as T;
}

/** Taille d'une page de l'API (sans paramètre, elle rend les 100 premiers éléments). */
const PAGE_SIZE = 100;
/** Garde-fou : 5 000 entrées par rubrique. */
const MAX_PAGES = 50;

/**
 * Liste complète d'une rubrique : les pages suivantes ne sont demandées que si la précédente est
 * pleine. Une page en échec fait échouer l'ensemble : une liste tronquée passerait pour complète.
 */
async function requestAll<T extends { id: string }>(url: string, token: string): Promise<T[]> {
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` } };
  const items = new Map<string, T>();
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await request<unknown>(page === 0 ? url : `${url}?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`, init);
    if (!Array.isArray(data)) break;
    const before = items.size;
    for (const item of data as T[]) items.set(item.id, item);
    if (data.length < PAGE_SIZE || items.size === before) break;
  }
  return [...items.values()];
}

export interface SearchSpeciesFilters {
  /** Groupe demandé (classe GBIF : « Mammalia », « Aves »…). */
  class?: string;
  /** `gbif` : espèces hors du catalogue Captivia, cherchées à la demande de l'utilisateur. */
  source?: 'catalog' | 'gbif';
}

export interface SpeciesSearchPage {
  results?: unknown[];
  total?: number;
  source?: string;
  /** Aucun résultat : fiches au nom approchant. */
  suggestions?: unknown[];
  /** Service externe indisponible : une liste vide ne prouve rien. */
  degraded?: boolean;
}

export type MedicationKind = 'treatment' | 'dewormer' | 'antiparasitic' | 'supplement';
export type MedicationFrequency = 'daily' | 'every_x_hours' | 'weekly' | 'every_x_days' | 'every_x_months';

export interface Medication {
  id: string;
  /** Absent d'une réponse antérieure à ce champ : un traitement. */
  kind?: MedicationKind;
  name: string;
  dose: string;
  unit?: string | null;
  frequency: MedicationFrequency;
  /** Pas en heures, pour `every_x_hours`. */
  intervalHours?: number | null;
  /** Pas en jours ou en mois, pour `every_x_days` et `every_x_months`. */
  intervalCount?: number | null;
  /** Heures de prise « HH:mm », dans l'ordre de la journée. */
  times?: string[];
  startDate: string;
  endDate?: string | null;
  notes?: string | null;
  active: boolean;
}

export interface VetAppointment {
  id: string;
  vetName: string;
  reason?: string | null;
  date: string;
  location?: string | null;
  notes?: string | null;
  status: 'scheduled' | 'done' | 'cancelled';
  reminderDays: number[];
  /** Rappel N heures avant ; `null` : pas de rappel le jour même. */
  reminderHours?: number | null;
}

export interface AnimalMeasurement {
  id: string;
  weightKg?: number | null;
  heightCm?: number | null;
  measuredAt: string;
  notes?: string | null;
}

export interface Vaccination {
  id: string;
  name: string;
  date: string;
  nextDueDate?: string | null;
  batchNumber?: string | null;
  vetName?: string | null;
  notes?: string | null;
}

export type BreedingEventType = 'heat' | 'mating' | 'pregnancy' | 'birth' | 'weaning' | 'laying' | 'incubation' | 'hatching';

export interface BreedingRecord {
  id: string;
  eventType: BreedingEventType;
  date: string;
  partnerName?: string | null;
  offspringCount?: number | null;
  notes?: string | null;
}

export interface SpeciesReproduction {
  id: string;
  speciesId: number;
  season?: string | null;
  gestationDays?: number | null;
  incubationDays?: number | null;
  litterSizeMin?: number | null;
  litterSizeMax?: number | null;
  sexualMaturityMonths?: number | null;
  breedingDifficulty?: string | null;
  notes?: string | null;
}

/** Référence parente d'un animal (père/mère) renvoyée par le backend (module F). */
export interface AnimalParent {
  id: string;
  name: string;
  sex?: string;
  photos?: string[];
}

export type IdentificationType = 'microchip' | 'tattoo' | 'ring' | 'other';
export type ArchiveReason = 'deceased' | 'rehomed' | 'other';

/** Animal du user (module F : parenté + groupe/enclos). */
export interface Animal {
  id: string;
  name: string;
  speciesId: number;
  birthDate?: string | null;
  sex?: string | null;
  photos?: string[];
  notes?: string | null;
  publicSlug?: string | null;
  /** Numéro d'identification et sa nature : jamais envoyés à la page publique. */
  identificationNumber?: string | null;
  identificationType?: IdentificationType | null;
  /** `null` : non renseigné. */
  sterilized?: boolean | null;
  distinctiveMarks?: string | null;
  allergies?: string | null;
  /** Archivé : hors du quotidien et de la limite gratuite, carnet en lecture. */
  archivedAt?: string | null;
  archiveReason?: ArchiveReason | null;
  fatherId?: string | null;
  motherId?: string | null;
  groupName?: string | null;
  father?: AnimalParent | null;
  mother?: AnimalParent | null;
  /** Fourni par la liste seulement : noms de l'espèce ou de la race. */
  speciesProfile?: AnimalSpeciesNames | null;
}

export interface AnimalSpeciesNames {
  commonNameFr?: string | null;
  scientificName: string;
  subcategory?: string | null;
}

/** Routine par défaut proposée pour une espèce (module D). */
export interface SpeciesRoutineTemplate {
  id: string;
  speciesId: number;
  type: string;
  name?: string | null;
  frequency: string;
  schedule: Record<string, unknown> | null;
  order: number;
}

/** GET /users/me/subscription (W6-08) — abonnement via App Store / Google Play (RevenueCat). */
export interface SubscriptionStatusView {
  premium: boolean;
  /** Compatibilité avec l'ancien format. */
  isPremium: boolean;
  plan?: 'monthly' | 'yearly';
  source?: 'APPLE' | 'GOOGLE' | 'MANUAL' | null;
  status?: 'ACTIVE' | 'IN_GRACE_PERIOD' | 'CANCELLED' | 'EXPIRED' | 'BILLING_ISSUE' | 'REFUNDED' | null;
  productId?: string | null;
  currentPeriodEnd?: string | null;
  willRenew?: boolean;
  manageUrl?: string | null;
}

/** GET /auth/sessions — un appareil ou navigateur connecté au compte. */
export interface DeviceSession {
  id: string;
  device: { os: string | null; browser: string | null; app: boolean };
  lastActiveAt: string;
  current: boolean;
}

/** Soin à rappeler créé : prévient l'app native (rappels de l'appareil, proposition des notifications). */
function careCreated<T>(value: T): T {
  notifyCareScheduled();
  return value;
}

/** Soin modifié ou supprimé : les rappels programmés sur le téléphone ne sont plus à jour. */
function careChanged<T>(value: T): T {
  notifyCareChanged();
  return value;
}

const localeQuery = (locale?: string) => (!locale || locale === 'fr' ? '' : `?locale=${encodeURIComponent(locale)}`);

export type CarnetImportSection =
  | 'healthRecords'
  | 'measurements'
  | 'vaccinations'
  | 'medications'
  | 'vetAppointments'
  | 'breedingRecords'
  | 'routines'
  | 'environmentReadings'
  | 'actionLogs';

export interface CarnetImportPreview {
  animal: { name: string; speciesId: number };
  /** Entrées reprises, et entrées incomplètes laissées de côté. */
  sections: Record<CarnetImportSection, { kept: number; skipped: number }>;
}

export const api = {
  // Species endpoints
  searchSpecies: async (
    query: string,
    limit = 20,
    offset = 0,
    filters?: SearchSpeciesFilters
  ) => {
    const params = new URLSearchParams();
    params.set('q', query);
    params.set('limit', String(limit));
    params.set('offset', String(offset));
    if (filters?.class) params.set('class', filters.class);
    if (filters?.source) params.set('source', filters.source);
    return request<SpeciesSearchPage>(`${API_URL}/species/search?${params.toString()}`);
  },

  /** `locale` : langue des sections rédigées ; chacune revient en français si elle n'est pas traduite. */
  getSpecies: async (id: string, locale = 'fr') => {
    return request(`${API_URL}/species/${id}${localeQuery(locale)}`);
  },

  getMedia: async (id: string) => {
    return request(`${API_URL}/species/${id}/media`);
  },

  // Health endpoints
  getSpeciesHealth: async (id: string, disease?: string, locale = 'fr') => {
    const params = new URLSearchParams();
    if (disease) params.set('disease', disease);
    params.set('locale', locale);
    return request(`${API_URL}/species/${id}/health?${params.toString()}`);
  },

  // Legislation endpoints
  getSpeciesLegislation: async (id: string, country?: string) => {
    const params = country ? `?country=${country}` : '';
    return request(`${API_URL}/species/${id}/legislation${params}`);
  },

  // Food endpoints
  /** Produits pour chien ou chat (nom scientifique) ; liste vide pour tout autre animal. */
  getFoodBySpecies: async (species: string) => {
    return request(`${API_URL}/food/species/${encodeURIComponent(species)}`);
  },

  // Equipment endpoints
  getRecommendedEquipment: async (
    speciesId?: number,
    category?: string,
    size?: string
  ) => {
    const params = new URLSearchParams();
    if (speciesId) params.set('speciesId', speciesId.toString());
    if (category) params.set('category', category);
    if (size) params.set('size', size);
    return request(`${API_URL}/equipment?${params.toString()}`);
  },

  // Magasins / liens d'affiliation (par catégorie d'espèce)
  getAffiliateStores: async (category?: string, type?: string) => {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (type) params.set('type', type);
    const qs = params.toString();
    return request<{ id: string; name: string; url: string; description?: string; categories: string[]; types: string[] }[]>(
      `${API_URL}/affiliate-stores${qs ? `?${qs}` : ''}`
    );
  },

  // Animals endpoints
  /** Animaux du quotidien : sans ceux qui sont archivés, qu'aucun écran de tous les jours ne propose. */
  getMyAnimals: async (token: string): Promise<Animal[]> =>
    (await requestAll<Animal>(`${API_URL}/users/me/animals`, token)).filter((animal) => !animal.archivedAt),

  /** Tous les animaux, archivés compris (liste des animaux, choix d'un parent). */
  getAllAnimals: async (token: string): Promise<Animal[]> => requestAll<Animal>(`${API_URL}/users/me/animals`, token),

  getAnimal: async (id: string, token: string) => {
    const url = `${API_URL}/users/me/animals/${id}`;
    return request(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  },

  createAnimal: async (data: object, token: string) => {
    return request(`${API_URL}/users/me/animals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    });
  },

  updateAnimal: async (id: string, data: object, token: string) => {
    return request(`${API_URL}/users/me/animals/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    });
  },

  deleteAnimal: async (id: string, token: string) => {
    return request(`${API_URL}/users/me/animals/${id}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  },

  /** Range l'animal hors du quotidien (décès, nouveau foyer, autre) ; son carnet reste lisible. */
  archiveAnimal: async (id: string, reason: ArchiveReason, token: string) => {
    return request<Pick<Animal, 'id' | 'archivedAt' | 'archiveReason'>>(`${API_URL}/users/me/animals/${id}/archive`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reason }),
    });
  },

  /** 403 `ANIMAL_LIMIT` quand l'offre gratuite n'a plus de place : l'API décide. */
  unarchiveAnimal: async (id: string, token: string) => {
    return request<Pick<Animal, 'id' | 'archivedAt' | 'archiveReason'>>(`${API_URL}/users/me/animals/${id}/unarchive`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  },

  // Descendants (petits) d'un animal (module F)
  getOffspring: async (animalId: string, token: string): Promise<Animal[]> =>
    requestAll<Animal>(`${API_URL}/users/me/animals/${animalId}/offspring`, token),

  // Grade
  getGrade: async (token: string) => {
    return request(`${API_URL}/users/me/grade`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  // Routines endpoints
  /** `locale` : langue des noms recommandés (défaut : celle du compte). */
  getAnimalRoutines: async (animalId: string, token: string, locale?: string) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/routines${localeQuery(locale)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
  },

  getRoutineTemplates: async (animalId: string, token: string, locale?: string) => {
    try {
      const data = await request(
        `${API_URL}/users/me/animals/${animalId}/routine-templates${localeQuery(locale)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
      return Array.isArray(data) ? (data as SpeciesRoutineTemplate[]) : [];
    } catch (err) {
      // 404 = aucune routine par défaut pour cette espèce → liste vide
      if (err instanceof ApiError && err.status === 404) return [];
      throw err;
    }
  },

  createRoutine: async (animalId: string, data: object, token: string) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/routines`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    ).then(careCreated);
  },

  updateRoutine: async (
    animalId: string,
    routineId: string,
    data: object,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/routines/${routineId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    ).then(careChanged);
  },

  deleteRoutine: async (
    animalId: string,
    routineId: string,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/routines/${routineId}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    ).then(careChanged);
  },

  // Health records (carnet de santé)
  getAnimalHealthRecords: async (animalId: string, token: string): Promise<CarnetHealthRecord[]> =>
    requestAll<CarnetHealthRecord>(`${API_URL}/users/me/animals/${animalId}/health-records`, token),

  createAnimalHealthRecord: async (
    animalId: string,
    data: { type: string; title: string; date: string; notes?: string; details?: object },
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/health-records`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    );
  },

  updateAnimalHealthRecord: async (
    animalId: string,
    recordId: string,
    data: { type?: string; title?: string; date?: string; notes?: string | null; details?: object },
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/health-records/${recordId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    );
  },

  deleteAnimalHealthRecord: async (
    animalId: string,
    recordId: string,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/health-records/${recordId}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
  },

  // Medications (traitements médicaux)
  getMedications: async (animalId: string, token: string): Promise<Medication[]> =>
    requestAll<Medication>(`${API_URL}/users/me/animals/${animalId}/medications`, token),

  createMedication: async (
    animalId: string,
    data: Partial<Medication>,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/medications`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    ).then(careCreated);
  },

  updateMedication: async (
    animalId: string,
    medicationId: string,
    data: Partial<Medication>,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/medications/${medicationId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    ).then(careChanged);
  },

  deleteMedication: async (
    animalId: string,
    medicationId: string,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/medications/${medicationId}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    ).then(careChanged);
  },

  // Vet appointments (rendez-vous vétérinaires)
  getVetAppointments: async (animalId: string, token: string): Promise<VetAppointment[]> =>
    requestAll<VetAppointment>(`${API_URL}/users/me/animals/${animalId}/vet-appointments`, token),

  createVetAppointment: async (
    animalId: string,
    data: Partial<VetAppointment>,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/vet-appointments`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    ).then(careCreated);
  },

  updateVetAppointment: async (
    animalId: string,
    appointmentId: string,
    data: Partial<VetAppointment>,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/vet-appointments/${appointmentId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    ).then(careChanged);
  },

  deleteVetAppointment: async (
    animalId: string,
    appointmentId: string,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/vet-appointments/${appointmentId}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    ).then(careChanged);
  },

  // Measurements (poids & mesures)
  getMeasurements: async (animalId: string, token: string): Promise<AnimalMeasurement[]> =>
    requestAll<AnimalMeasurement>(`${API_URL}/users/me/animals/${animalId}/measurements`, token),

  createMeasurement: async (
    animalId: string,
    data: Partial<AnimalMeasurement>,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/measurements`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    );
  },

  updateMeasurement: async (
    animalId: string,
    measurementId: string,
    data: Partial<AnimalMeasurement>,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/measurements/${measurementId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    );
  },

  deleteMeasurement: async (
    animalId: string,
    measurementId: string,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/measurements/${measurementId}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
  },

  // Vaccinations
  getVaccinations: async (animalId: string, token: string): Promise<Vaccination[]> =>
    requestAll<Vaccination>(`${API_URL}/users/me/animals/${animalId}/vaccinations`, token),

  createVaccination: async (
    animalId: string,
    data: Partial<Vaccination>,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/vaccinations`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    ).then(careCreated);
  },

  updateVaccination: async (
    animalId: string,
    vaccinationId: string,
    data: Partial<Vaccination>,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/vaccinations/${vaccinationId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    ).then(careChanged);
  },

  deleteVaccination: async (
    animalId: string,
    vaccinationId: string,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/vaccinations/${vaccinationId}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    ).then(careChanged);
  },

  // Breeding records (suivi de reproduction)
  getBreedingRecords: async (animalId: string, token: string): Promise<BreedingRecord[]> =>
    requestAll<BreedingRecord>(`${API_URL}/users/me/animals/${animalId}/breeding`, token),

  createBreedingRecord: async (
    animalId: string,
    data: Partial<BreedingRecord>,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/breeding`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    );
  },

  updateBreedingRecord: async (
    animalId: string,
    recordId: string,
    data: Partial<BreedingRecord>,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/breeding/${recordId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      }
    );
  },

  deleteBreedingRecord: async (
    animalId: string,
    recordId: string,
    token: string
  ) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/breeding/${recordId}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
  },

  // Reproduction de l'espèce (public)
  getSpeciesReproduction: async (speciesId: string, locale = 'fr'): Promise<SpeciesReproduction | null> => {
    let data: unknown;
    try {
      data = await request(`${API_URL}/species/${speciesId}/reproduction${localeQuery(locale)}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
    if (!data || typeof data !== 'object' || Object.keys(data as object).length === 0) return null;
    return data as SpeciesReproduction;
  },

  // Carnet de santé (export)
  /** Ce que reprendrait l'import d'un carnet exporté ; rien n'est écrit. */
  previewCarnetImport: async (carnet: object, token: string): Promise<CarnetImportPreview> => {
    return request(
      `${API_URL}/users/me/animals/import/preview`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ carnet }) },
      { timeoutMs: 60_000 }
    );
  },

  /** Crée un animal et tout son carnet, ou rien. */
  importCarnet: async (carnet: object, token: string): Promise<{ animal: Animal }> => {
    return request(
      `${API_URL}/users/me/animals/import`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ carnet }) },
      { timeoutMs: 60_000 }
    );
  },

  exportCarnet: async (animalId: string, token: string): Promise<Blob> => {
    // Export potentiellement volumineux : délai plus large que les appels JSON.
    const response = await safeFetch(
      `${API_URL}/users/me/animals/${animalId}/carnet/export`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
      { timeoutMs: 60_000 }
    );
    if (!response.ok) {
      const data = await readJson(response, false);
      throw new ApiError(response.status, errorMessage(data, response));
    }
    return response.blob();
  },

  /** Carnet de santé (JSON) pour la mise en page imprimable (Premium : 403 sinon). */
  getCarnetExport: async (animalId: string, token: string): Promise<CarnetExport> => {
    return request<CarnetExport>(
      `${API_URL}/users/me/animals/${animalId}/carnet/export`,
      { headers: { Authorization: `Bearer ${token}` } },
      { timeoutMs: 60_000 }
    );
  },

  // History endpoints
  getAnimalHistory: async (animalId: string, token: string, limit = 100, locale?: string) => {
    return request(
      `${API_URL}/users/me/animals/${animalId}/history?limit=${limit}${locale ? `&locale=${encodeURIComponent(locale)}` : ''}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
  },

  // Auth endpoints
  // consent : obligatoire côté backend (W2-03) — CGU/confidentialité + âge ≥ 15 ans
  register: async (
    email: string,
    password: string,
    locale = 'fr',
    consent?: { acceptTerms: boolean; ageConfirmed: boolean },
  ) => {
    return request<AuthPayload>(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, locale, timezone: deviceTimeZone(), ...consent }),
    });
  },

  login: async (email: string, password: string) => {
    return request<AuthPayload>(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  },

  forgotPassword: async (email: string) => {
    return request<{ message: string }>(`${API_URL}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
  },

  resetPassword: async (token: string, newPassword: string) => {
    return request<{ message: string }>(`${API_URL}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });
  },

  changePassword: async (
    token: string,
    currentPassword: string,
    newPassword: string
  ) => {
    return request<{ message: string; accessToken: string; refreshToken?: string }>(
      `${API_URL}/auth/change-password`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      },
    );
  },

  /** Révoque la session courante (famille du refresh token). Idempotent. */
  logout: async (refreshToken: string) => {
    return request<{ message: string }>(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
  },

  /** « Se déconnecter de tous les appareils ». */
  logoutAll: async (token: string) => {
    return request<{ message: string }>(`${API_URL}/auth/logout-all`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  /** W2-04 — valide le lien reçu par e-mail. */
  verifyEmail: async (token: string) => {
    return request<{ message: string; emailVerified: boolean; alreadyVerified?: boolean }>(`${API_URL}/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
  },

  /** W2-04 — renvoie l'e-mail de vérification (429 si demandé il y a moins d'une minute). */
  resendVerification: async (token: string) => {
    return request<{ message: string; alreadyVerified: boolean }>(
      `${API_URL}/auth/resend-verification`,
      { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
    );
  },

  /** Langue et fuseau du compte (e-mails, notifications). Accepté aussi pour un invité. */
  updateProfile: async (token: string, data: { locale?: string; timezone?: string }) => {
    return request<SessionUser>(`${API_URL}/users/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
  },

  /** Acceptation de la version des conditions affichée par ce site (409 `TERMS_VERSION_MISMATCH`). */
  acceptTerms: async (token: string, version: string) => {
    return request<SessionUser>(`${API_URL}/users/me/terms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ version }),
    });
  },

  /** Appareils connectés (une session par appareil ou navigateur). */
  getSessions: async (token: string): Promise<DeviceSession[]> => {
    const list = await request<unknown>(`${API_URL}/auth/sessions`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return Array.isArray(list) ? (list as DeviceSession[]) : [];
  },

  revokeSession: async (token: string, id: string) => {
    await request(`${API_URL}/auth/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  /** Envoie un lien de confirmation à la nouvelle adresse ; l'ancienne reste valable jusque-là. */
  changeEmail: async (token: string, newEmail: string, password: string) => {
    return request<{ pendingEmail: string }>(`${API_URL}/auth/change-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ newEmail, password }),
    });
  },

  confirmEmailChange: async (linkToken: string) => {
    return request<{ email: string; alreadyConfirmed: boolean }>(`${API_URL}/auth/confirm-email-change`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: linkToken }),
    });
  },

  getProfile: async (token: string) => {
    return request(`${API_URL}/auth/me`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  },

  // Subscription (Premium)
  getSubscription: async (token: string) => {
    return request<SubscriptionStatusView>(`${API_URL}/users/me/subscription`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  /** Toujours 501 : l'abonnement se souscrit uniquement dans l'application mobile (W6-08). */
  subscribe: async (plan: 'monthly' | 'yearly', token: string) => {
    return request<{ isPremium: boolean; plan: string }>(`${API_URL}/users/me/subscription`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ plan }),
    });
  },

  /** État du partage public d'un animal. L'URL est construite par le backend (W0-06). */
  getAnimalPublicLink: async (animalId: string, token: string, locale?: string): Promise<PublicLinkState> => {
    const qs = locale ? `?locale=${encodeURIComponent(locale)}` : '';
    return request<PublicLinkState>(
      `${API_URL}/users/me/animals/${animalId}/public-link${qs}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
  },

  updateAnimalPublicLink: async (
    animalId: string,
    token: string,
    body: { enabled?: boolean; showHealth?: boolean },
    locale?: string,
  ): Promise<PublicLinkState> => {
    const qs = locale ? `?locale=${encodeURIComponent(locale)}` : '';
    return request<PublicLinkState>(
      `${API_URL}/users/me/animals/${animalId}/public-link${qs}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      }
    );
  },

  regenerateAnimalPublicLink: async (animalId: string, token: string, locale?: string): Promise<PublicLinkState> => {
    const qs = locale ? `?locale=${encodeURIComponent(locale)}` : '';
    return request<PublicLinkState>(
      `${API_URL}/users/me/animals/${animalId}/public-link/regenerate${qs}`,
      { method: 'POST', headers: { Authorization: `Bearer ${token}` } }
    );
  },

  /** `photo: false` : tout sauf la photo enregistrée dans la fiche, pour un réseau lent. */
  getPublicAnimal: async (slug: string, { photo = true }: { photo?: boolean } = {}): Promise<PublicAnimalProfile> => {
    return request<PublicAnimalProfile>(`${API_URL}/public/animal/${encodeURIComponent(slug)}${photo ? '' : '?photo=0'}`);
  },

  /** « J'ai vu cet animal » : message relayé par e-mail au propriétaire, sans compte. */
  sendSighting: async (slug: string, body: { message: string; contact?: string; website?: string }): Promise<{ status: string }> => {
    return request<{ status: string }>(`${API_URL}/public/animal/${encodeURIComponent(slug)}/sightings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      // Le serveur attend que l'e-mail soit parti : renoncer avant lui ferait envoyer deux fois.
    }, { timeoutMs: 45_000 });
  },

  getLostNotice: async (animalId: string, token: string): Promise<LostNoticeState> => {
    return request<LostNoticeState>(lostNoticeUrl(animalId), { headers: { Authorization: `Bearer ${token}` } });
  },

  publishLostNotice: async (animalId: string, token: string, body: LostNoticeInput): Promise<LostNoticeState> => {
    return request<LostNoticeState>(lostNoticeUrl(animalId), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  },

  /** « Toujours perdu » : l'avis reste en ligne pour une période, ou y revient tel quel. */
  confirmLostNotice: async (animalId: string, token: string): Promise<LostNoticeState> => {
    return request<LostNoticeState>(`${lostNoticeUrl(animalId)}/confirm`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  },

  /** « Il est retrouvé » : les informations publiques sont effacées aussitôt. */
  closeLostNotice: async (animalId: string, token: string): Promise<LostNoticeState> => {
    return request<LostNoticeState>(lostNoticeUrl(animalId), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  },
};

/** Question sans session et sans effet : l'API est-elle là ? */
const health = (signal?: AbortSignal) => fetch(`${API_URL}/health`, { cache: 'no-store', signal });

/** Le serveur répond-il ? Rejette s'il est injoignable. */
export async function isApiAwake(): Promise<boolean> {
  return (await health()).ok;
}

/** Fiches à indexer : lues par le serveur pour le plan du site, sans session. */
export const fetchIndexableSpecies = (init: RequestInit) => fetch(`${API_URL}/species/ids`, init);

/** Attend le réveil de l'API (lib/wake.ts). */
export const waitForApi = (noticeAfterMs?: number) => waitUntilAwake(health, noticeAfterMs);
