/** Relevés d'habitat : appels `/users/me/animals/:id/readings`. */
import { request } from '@/lib/api';
import { API_URL } from '@/lib/config';

/** Mesures d'un relevé (`null` : non mesuré). Mêmes noms que l'API. */
export const READING_FIELDS = [
  'temperatureC',
  'hotspotC',
  'humidity',
  'ph',
  'salinity',
  'ammonia',
  'nitrite',
  'nitrate',
  'gh',
  'kh',
  'waterChangePercent',
] as const;
export type ReadingField = (typeof READING_FIELDS)[number];
export type ReadingValues = Partial<Record<ReadingField, number | null>>;

export interface Reading extends Record<ReadingField, number | null> {
  id: string;
  takenAt: string;
  notes: string | null;
}

export type ReadingInput = ReadingValues & { id?: string; takenAt?: string; notes?: string | null };

interface ReadingsPage {
  items: Reading[];
  nextCursor: string | null;
}

const PAGE = 200;
/** Au-delà, la page dit qu'elle s'arrête aux relevés les plus récents. */
export const MAX_READINGS = 2000;

const base = (animalId: string) => `${API_URL}/users/me/animals/${encodeURIComponent(animalId)}/readings`;
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

export function listReadings(animalId: string, token: string, { limit = PAGE, cursor }: { limit?: number; cursor?: string | null } = {}) {
  const query = new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) });
  return request<ReadingsPage>(`${base(animalId)}?${query}`, { headers: headers(token) });
}

/**
 * Tous les relevés, du plus récent au plus ancien, page après page. `onPage` reçoit chaque page :
 * l'écran s'affiche dès la première, et un relevé ajouté entre-temps n'est pas écrasé. Rend `false` si la limite d'affichage est atteinte.
 */
export async function loadReadings(animalId: string, token: string, onPage: (items: Reading[], first: boolean) => boolean): Promise<boolean> {
  let count = 0;
  let cursor: string | null = null;
  do {
    const page: ReadingsPage = await listReadings(animalId, token, { cursor });
    if (!onPage(page.items, count === 0)) return true;
    count += page.items.length;
    cursor = page.nextCursor;
  } while (cursor && count < MAX_READINGS);
  return cursor === null;
}

export const createReading = (animalId: string, token: string, input: ReadingInput) =>
  request<Reading>(base(animalId), { method: 'POST', headers: headers(token), body: JSON.stringify(input) });

export const updateReading = (animalId: string, id: string, token: string, input: ReadingInput) =>
  request<Reading>(`${base(animalId)}/${encodeURIComponent(id)}`, { method: 'PATCH', headers: headers(token), body: JSON.stringify(input) });

export const deleteReading = (animalId: string, id: string, token: string) =>
  request<void>(`${base(animalId)}/${encodeURIComponent(id)}`, { method: 'DELETE', headers: headers(token) });

/** Corps à renvoyer pour recréer un relevé supprimé (même date, mêmes valeurs, même note). */
export function readingInputOf(reading: Reading): ReadingInput {
  const values = Object.fromEntries(READING_FIELDS.map((field) => [field, reading[field]])) as ReadingValues;
  return { ...values, takenAt: reading.takenAt, notes: reading.notes };
}
