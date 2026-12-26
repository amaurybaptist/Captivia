import vetData from '@/content/vets/belgium-vets.json';
import verifiedData from '@/content/vets/verified-belgium.json';
import localityData from '@/content/vets/belgium-localities.json';
import { normalizeVetText, vetSearchQuery } from './search-query';

export type Point = readonly number[];
export interface VetOffice {
  id: string;
  name?: string;
  street?: string;
  number?: string;
  postcode?: string;
  city?: string;
  phone?: string;
  website?: string;
  email?: string;
  nac?: boolean;
  source?: string;
  checked?: string;
  approximate?: boolean;
  point: Point;
}
export interface Locality {
  name: string;
  postcode: string;
  region: string;
  point: Point;
}
export interface VetResult extends VetOffice { distance: number }

export const VET_DATA_DATE = vetData.date;
export const LOCALITIES: readonly Locality[] = localityData.entries;
const fromOpenData: readonly VetOffice[] = vetData.entries;
// Les fiches vérifiées indépendamment restent dans un fichier distinct. Un point de localité
// est utilisé uniquement pour retrouver les fiches sans point OSM ; il ne situe pas le cabinet.
const verifiedOffices = verifiedData.flatMap((entry): VetOffice[] => {
  const existing = fromOpenData.find((office) => office.id === entry.id);
  const locality = LOCALITIES.find((place) => place.name === entry.locality && place.postcode === entry.postcode);
  const point = existing?.point ?? locality?.point;
  return point ? [{ ...existing, ...entry, point, approximate: !existing }] : [];
});
export const VET_OFFICES: readonly VetOffice[] = [...verifiedOffices, ...fromOpenData.filter((office) => !verifiedOffices.some((entry) => entry.id === office.id))];
export const RADII = [5, 10, 20, 50] as const;
export type Radius = (typeof RADII)[number];

export function distanceKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

export function localityMatches(raw: string): Locality[] {
  const value = normalizeVetText(vetSearchQuery(raw) ?? raw);
  if (!value) return [];
  const exact = LOCALITIES.filter((place) => value === normalizeVetText(place.name) || value === place.postcode || value === normalizeVetText(`${place.postcode} ${place.name}`) || value === normalizeVetText(`${place.name} ${place.postcode}`));
  return exact;
}

export function localitySuggestions(raw: string): Locality[] {
  const q = normalizeVetText(vetSearchQuery(raw) ?? raw);
  if (q.length < 2) return [];
  return LOCALITIES.filter((place) => normalizeVetText(place.name).startsWith(q) || place.postcode.startsWith(q)).slice(0, 8);
}

export function findVets(places: readonly Locality[], radius: Radius): VetResult[] {
  if (!places.length) return [];
  const results = VET_OFFICES.map((office) => ({ ...office, distance: Math.min(...places.map((place) => distanceKm(place.point, office.point))) }))
    .filter((office) => office.distance <= radius)
    .sort((a, b) => {
      const aLocal = places.some((p) => p.postcode === a.postcode);
      const bLocal = places.some((p) => p.postcode === b.postcode);
      return Number(bLocal) - Number(aLocal) || a.distance - b.distance || a.id.localeCompare(b.id);
    });
  // Un même cabinet peut être cartographié comme un nœud et un bâtiment. Un nom seul ne
  // suffit pas (chaînes de cliniques) : on regroupe seulement les objets voisins au même nom.
  const deduped: VetResult[] = [];
  for (const office of results) {
    const name = normalizeVetText(office.name ?? '');
    const prior = name && deduped.find((other) => normalizeVetText(other.name ?? '') === name && distanceKm(other.point, office.point) < 0.1);
    if (!prior) deduped.push(office);
    else {
      prior.phone ??= office.phone;
      prior.website ??= office.website;
      prior.email ??= office.email;
      prior.street ??= office.street;
      prior.number ??= office.number;
      prior.postcode ??= office.postcode;
      prior.city ??= office.city;
      prior.nac ||= office.nac;
    }
  }
  return deduped;
}

export function officeMapLink(office: VetOffice): string {
  if (office.approximate) return mapSearchLink([office.name, office.street, office.number, office.postcode, office.city, 'Belgium'].filter(Boolean).join(' '), '');
  const id = office.id;
  const types = { n: 'node', w: 'way', r: 'relation' } as const;
  const kind = types[id[0] as keyof typeof types];
  return kind && /^\d+$/.test(id.slice(1)) ? `https://www.openstreetmap.org/${kind}/${id.slice(1)}` : 'https://www.openstreetmap.org/';
}

/** Le contact est un lien sortant explicite, jamais une requête automatique ni un suivi. */
export function safeWebsite(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function safePhone(value: string | undefined): string | null {
  if (!value || !/^\+?[\d ()./-]{6,32}$/.test(value)) return null;
  const normalized = value.replace(/^00/, '+');
  const digits = (normalized.startsWith('+') ? normalized.replace(/\(0\)/, '') : normalized).replace(/[^\d+]/g, '');
  return /^\+?\d{6,16}$/.test(digits) ? `tel:${digits}` : null;
}

export function safeEmail(value: string | undefined): string | null {
  return value && /^[a-zA-Z0-9._+%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value) ? `mailto:${encodeURIComponent(value).replace('%40', '@')}` : null;
}

export const mapSearchLink = (query: string, word: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${word} ${query}`.trim())}`;
