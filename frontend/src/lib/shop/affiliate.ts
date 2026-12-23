/**
 * Liens d'affiliation : ce qui rapporte une commission à Captivia quand une personne achète.
 *
 * `NEXT_PUBLIC_AFFILIATE_LINKS` (Netlify et build mobile) liste les programmes où le compte est
 * accepté, séparés par des espaces, un par magasin et par pays :
 *
 *   FR.amazon=captivia-21 FR.zooplus=https://www.awin1.com/cread.php?awinmid=…&awinaffid=…&ued={url}
 *
 * Amazon prend l'identifiant de suivi seul ; les autres, l'adresse de la régie où `{url}` est
 * remplacé par la page du magasin. Ces identifiants se lisent dans chaque lien : ce ne sont pas des
 * secrets. Sans entrée, le lien reste un lien ordinaire et rien n'annonce d'affiliation.
 */
import { AISLES, SHOP_COUNTRIES, shopsOf, type Aisle, type Shop, type ShopCountry } from './shops';

type Programs = ReadonlyMap<string, string>;

const TRACKING_ID = /^[A-Za-z0-9][A-Za-z0-9-]{1,60}$/;

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Une entrée mal formée ou un magasin inconnu est ignoré : le lien reste ordinaire, jamais cassé. */
export function parseAffiliateLinks(raw: string | null | undefined): Programs {
  const programs = new Map<string, string>();
  for (const entry of (raw ?? '').trim().split(/\s+/)) {
    const at = entry.indexOf('=');
    const [country, id] = entry.slice(0, Math.max(at, 0)).split('.');
    const value = entry.slice(at + 1);
    if (!(SHOP_COUNTRIES as readonly string[]).includes(country) || !shopsOf(country as ShopCountry).some((shop) => shop.id === id)) continue;
    const valid = id === 'amazon' ? TRACKING_ID.test(value) : value.includes('{url}') && isHttps(value);
    if (valid) programs.set(`${country}.${id}`, value);
  }
  return programs;
}

const PROGRAMS = parseAffiliateLinks(process.env.NEXT_PUBLIC_AFFILIATE_LINKS);

export const isAffiliated = (country: ShopCountry, shop: Shop, programs: Programs = PROGRAMS) => programs.has(`${country}.${shop.id}`);

/**
 * Magasin ouvert par une liste de matériel : le premier affilié du pays qui couvre le rayon et sait
 * chercher un article, sinon le premier de la liste.
 */
export function buyShop(country: ShopCountry, aisle?: Aisle | null, programs: Programs = PROGRAMS): Shop {
  const needed = aisle ? [aisle] : AISLES;
  const shops = shopsOf(country).filter((shop) => shop.search && needed.every((entry) => shop.aisles.includes(entry)));
  return shops.find((shop) => isAffiliated(country, shop, programs)) ?? shops[0];
}

/** L'adresse suivie quand le compte est affilié à ce magasin, l'adresse telle quelle sinon. */
export function affiliateHref(country: ShopCountry, shop: Shop, href: string, programs: Programs = PROGRAMS): string {
  const program = programs.get(`${country}.${shop.id}`);
  if (!program) return href;
  if (shop.id !== 'amazon') return program.replace('{url}', encodeURIComponent(href));
  const url = new URL(href);
  url.searchParams.set('tag', program);
  return url.toString();
}

/** Enseignes dont le programme est actif, tous pays confondus : nommées par les pages légales et la transparence. */
export function affiliatedShopNames(programs: Programs = PROGRAMS): string[] {
  return [...new Set(SHOP_COUNTRIES.flatMap((country) => shopsOf(country).filter((shop) => isAffiliated(country, shop, programs)).map((shop) => shop.name)))];
}
