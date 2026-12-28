import petshopData from '../../../public/data/belgium-petshops.json';
import verifiedData from '@/content/petshops/verified-belgium.json';
import { distanceKm, normalizePlaceText, LOCALITIES, type Locality, type Point, type Radius } from '../directory/geography';
import { mapSearchLink } from '../directory/contact';

export interface PetShop {
  id: string;
  name?: string;
  street?: string;
  number?: string;
  postcode?: string;
  city?: string;
  phone?: string;
  website?: string;
  email?: string;
  hours?: string;
  source?: string;
  checked?: string;
  approximate?: boolean;
  point: Point;
}
export interface ShopResult extends PetShop { distance: number }

export const PETSHOP_DATA_DATE = petshopData.date;
const fromOpenData: readonly PetShop[] = petshopData.entries;
// Les données consultées sur les sites des magasins restent séparées de la base ODbL.
// Un commerce absent d'OSM n'est localisé qu'au centre de sa localité, jamais à une adresse supposée.
const verifiedShops = verifiedData.flatMap((entry): PetShop[] => {
  const existing = fromOpenData.find((shop) => shop.id === entry.id);
  const locality = LOCALITIES.find((place) => place.name === entry.locality && place.postcode === entry.postcode);
  const point = existing?.point ?? locality?.point;
  return point ? [{ ...existing, ...entry, point, approximate: !existing }] : [];
});
export const PET_SHOPS: readonly PetShop[] = [
  ...verifiedShops,
  ...fromOpenData.filter((shop) => !verifiedShops.some((entry) => entry.id === shop.id)),
];

export function findPetShops(places: readonly Locality[], radius: Radius): ShopResult[] {
  if (!places.length) return [];
  const results = PET_SHOPS.map((shop) => ({
    ...shop,
    distance: Math.min(...places.map((place) => distanceKm(place.point, shop.point))),
  })).filter((shop) => shop.distance <= radius).sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
  const deduped: ShopResult[] = [];
  for (const shop of results) {
    const name = normalizePlaceText(shop.name ?? '');
    const prior = name && deduped.find((other) => {
      if (normalizePlaceText(other.name ?? '') !== name) return false;
      const sameAddress = !!shop.street && !!shop.number && !!shop.postcode &&
        normalizePlaceText(other.street ?? '') === normalizePlaceText(shop.street) &&
        other.number === shop.number && other.postcode === shop.postcode;
      return sameAddress || (!other.approximate && !shop.approximate && distanceKm(other.point, shop.point) < 0.1);
    });
    if (!prior) deduped.push(shop);
    else {
      prior.street ??= shop.street;
      prior.number ??= shop.number;
      prior.postcode ??= shop.postcode;
      prior.city ??= shop.city;
      // Les coordonnées vérifiées priment sur un doublon OSM. Aucun statut « ouvert » n'est déduit.
      if (shop.source && !prior.source) {
        prior.phone = shop.phone ?? prior.phone;
        prior.website = shop.website ?? prior.website;
        prior.email = shop.email ?? prior.email;
        prior.hours = shop.hours ?? prior.hours;
        prior.source = shop.source;
        prior.checked = shop.checked;
      } else {
        prior.phone ??= shop.phone;
        prior.website ??= shop.website;
        prior.email ??= shop.email;
        prior.hours ??= shop.hours;
      }
    }
  }
  return deduped;
}

export function petShopMapLink(shop: PetShop): string {
  const kind = ({ n: 'node', w: 'way', r: 'relation' } as const)[shop.id[0] as 'n' | 'w' | 'r'];
  if (!shop.approximate && kind && /^\d+$/.test(shop.id.slice(1))) return `https://www.openstreetmap.org/${kind}/${shop.id.slice(1)}`;
  return mapSearchLink([shop.name, shop.street, shop.number, shop.postcode, shop.city, 'Belgium'].filter(Boolean).join(' '), '');
}
