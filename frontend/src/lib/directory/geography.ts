import localityData from '@/content/vets/belgium-localities.json';

/** Les deux annuaires partagent le même référentiel postal belge GeoNames (CC BY 3.0). */
export function normalizePlaceText(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export type Point = readonly number[];
export interface Locality {
  name: string;
  postcode: string;
  region: string;
  point: Point;
}
export const LOCALITIES: readonly Locality[] = localityData.entries;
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
  const value = normalizePlaceText(raw);
  if (!value) return [];
  const exact = LOCALITIES.filter((place) => value === normalizePlaceText(place.name) || value === place.postcode || value === normalizePlaceText(`${place.postcode} ${place.name}`) || value === normalizePlaceText(`${place.name} ${place.postcode}`));
  return exact;
}

export function localitySuggestions(raw: string): Locality[] {
  const q = normalizePlaceText(raw);
  if (q.length < 2) return [];
  return LOCALITIES.filter((place) => normalizePlaceText(place.name).startsWith(q) || place.postcode.startsWith(q)).slice(0, 8);
}
