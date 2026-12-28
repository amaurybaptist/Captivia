import vetData from '@/content/vets/belgium-vets.json';
import verifiedData from '@/content/vets/verified-belgium.json';
import { normalizeVetText, vetSearchQuery } from './search-query';

import { distanceKm, localityMatches as matchPlace, localitySuggestions as suggestPlace, LOCALITIES, type Point, type Locality, type Radius } from '../directory/geography';
import { mapSearchLink } from '../directory/contact';
export { distanceKm, LOCALITIES, RADII, type Point, type Locality, type Radius } from '../directory/geography';
export { mapSearchLink, safeEmail, safePhone, safeWebsite } from '../directory/contact';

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
export interface VetResult extends VetOffice { distance: number }

export const VET_DATA_DATE = vetData.date;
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
export function localityMatches(raw: string): Locality[] {
  return matchPlace(vetSearchQuery(raw) ?? raw);
}

export function localitySuggestions(raw: string): Locality[] {
  return suggestPlace(vetSearchQuery(raw) ?? raw);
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
