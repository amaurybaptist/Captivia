/**
 * Lien de garde : un proche s'occupe des animaux, sans compte. Le jeton est un secret porteur : il est
 * lu dans le fragment de l'adresse (`/garde#jeton`) et ne repart que dans le corps des POST, jamais dans
 * une URL de requête. Contrat : backend/src/care-share.
 */
import { request } from './api';
import { API_URL } from './config';
import type { PublicSpecies } from './api';
import type { AgendaItemStatus, AgendaItemType } from './agenda';
import { daysBetween, shiftDay } from './zoned-time';

export type SharePhase = 'upcoming' | 'active' | 'ended' | 'revoked';

export interface CareShareNote {
  id: string;
  note: string;
  animalId: string | null;
  createdAt: string;
}

export interface CareShareState {
  id: string;
  label: string;
  phase: SharePhase;
  /** Premier et dernier jour, dans le fuseau du compte. */
  startsOn: string;
  endsOn: string;
  animals: { id: string; name: string }[];
  instructions: string | null;
  contactName: string | null;
  contactPhone: string | null;
  vetName: string | null;
  vetPhone: string | null;
  canCheck: boolean;
  revokedAt: string | null;
  lastViewedAt: string | null;
  createdAt: string;
  checks: number;
  /** Du plus récent au plus ancien. */
  notes: CareShareNote[];
}

export interface CareShareInput {
  label: string;
  startsOn: string;
  endsOn: string;
  animalIds: string[];
  instructions: string | null;
  contactName: string | null;
  contactPhone: string | null;
  vetName: string | null;
  vetPhone: string | null;
  canCheck: boolean;
}

export interface SharedAnimal {
  id: string;
  name: string;
  speciesId: number;
  species: PublicSpecies | null;
  allergies: string | null;
  hasPhoto: boolean;
}

export interface SharedCare {
  id: string;
  type: AgendaItemType;
  kind: string | null;
  animalId: string;
  date: string;
  day: string;
  title: string;
  detail: string | null;
  status: AgendaItemStatus;
  late: boolean;
  /** Coché depuis ce lien : la personne peut revenir sur son geste. */
  mine: boolean;
}

export interface CareShareView {
  label: string;
  phase: 'upcoming' | 'active';
  /** Jour et fuseau du propriétaire : jamais ceux de l'appareil. */
  today: string;
  timeZone: string;
  startsOn: string;
  endsOn: string;
  canCheck: boolean;
  instructions: string | null;
  contactName: string | null;
  contactPhone: string | null;
  vetName: string | null;
  vetPhone: string | null;
  animals: SharedAnimal[];
  cares: SharedCare[];
  notes: CareShareNote[];
}

export type CareGesture = Pick<SharedCare, 'id' | 'status' | 'late' | 'mine'>;

/** Durée maximale d'une garde, jours compris, et début au plus loin (règles de l'API). */
export const MAX_SHARE_DAYS = 60;
export const MAX_SHARE_AHEAD_DAYS = 366;

export type PeriodProblem = 'missing' | 'order' | 'long' | 'past' | 'far';

/**
 * Ce qui cloche dans une période, avant l'envoi. `held` : période déjà enregistrée ; inchangée, elle
 * n'est pas revérifiée, et une garde commencée se prolonge sans toucher à son premier jour.
 */
export function periodProblem(startsOn: string, endsOn: string, today: string, held?: { startsOn: string; endsOn: string }): PeriodProblem | null {
  if (!startsOn || !endsOn) return 'missing';
  if (held && held.startsOn === startsOn && held.endsOn === endsOn) return null;
  const days = daysBetween(startsOn, endsOn) + 1;
  if (days < 1) return 'order';
  if (days > MAX_SHARE_DAYS) return 'long';
  if (endsOn < today || (!held && startsOn < today)) return 'past';
  if (startsOn > shiftDay(today, MAX_SHARE_AHEAD_DAYS)) return 'far';
  return null;
}

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Jeton du fragment (`#jeton`), ou null s'il manque ou a été coupé en route. */
export function tokenFromHash(hash: string): string | null {
  const value = hash.replace(/^#/, '').replace(/[.,;)\]>\s]+$/, '');
  return TOKEN.test(value) ? value : null;
}

const owner = `${API_URL}/users/me/care-shares`;
const guest = `${API_URL}/public/care-shares`;

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (method: string, body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

export const listCareShares = async (token: string): Promise<CareShareState[]> => {
  const data = await request<unknown>(owner, { headers: auth(token) });
  return Array.isArray(data) ? (data as CareShareState[]) : [];
};
export const createCareShare = (token: string, input: CareShareInput) =>
  request<{ share: CareShareState; url: string }>(owner, json('POST', input, auth(token)));
export const updateCareShare = (token: string, id: string, input: Partial<CareShareInput>) =>
  request<CareShareState>(`${owner}/${encodeURIComponent(id)}`, json('PATCH', input, auth(token)));
export const renewCareShareLink = (token: string, id: string) =>
  request<{ url: string }>(`${owner}/${encodeURIComponent(id)}/link`, { method: 'POST', headers: auth(token) });
export const revokeCareShare = (token: string, id: string) =>
  request<CareShareState>(`${owner}/${encodeURIComponent(id)}/revoke`, { method: 'POST', headers: auth(token) });
export const deleteCareShare = (token: string, id: string) =>
  request<unknown>(`${owner}/${encodeURIComponent(id)}`, { method: 'DELETE', headers: auth(token) });

// Page de la personne qui garde : aucune session, et pas de bandeau d'app en cas de coupure (`quiet`).
const post = <T>(path: string, body: unknown) => request<T>(`${guest}/${path}`, json('POST', body), { quiet: true });

export const viewSharedCare = (token: string, locale: string) => post<CareShareView>('view', { token, locale });
export const sharedPhoto = (token: string, animalId: string) => post<{ photo: string | null }>('photo', { token, animalId });
export const checkSharedCare = (token: string, itemId: string, done: boolean) => post<CareGesture>('check', { token, itemId, done });
export const leaveSharedNote = (token: string, note: string, animalId: string | null) =>
  post<CareShareNote>('notes', { token, note, ...(animalId ? { animalId } : {}) });
