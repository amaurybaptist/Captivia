import type { MetadataRoute } from 'next';
import { routing } from '../../i18n/routing';
import { API_URL, SHOP_ENABLED } from '@/lib/config';
import { getSiteUrl, languageAlternates, localizedPath } from '@/lib/seo';
import { shippedPublicPaths } from '@/lib/shipped-features';

/**
 * Pages publiques indexables ('' = accueil). Les pages privées (connexion, inscription,
 * mes-animaux, paramètres, animal-public) sont volontairement absentes : elles sont `noindex`.
 */
const PUBLIC_PATHS = [
  '',
  '/especes',
  '/habitat',
  '/guides',
  ...(SHOP_ENABLED ? ['/magasin'] : []),
  '/transparency',
  '/cgu',
  '/confidentialite',
  '/mentions-legales',
  '/sources-et-licences',
  '/suppression-compte',
  '/accessibilite',
  ...shippedPublicPaths(),
];

const absolute = (site: string, relative: string) => `${site}${relative === '/' ? '' : relative}`;

function entriesFor(path: string, lastModified?: string): MetadataRoute.Sitemap {
  const site = getSiteUrl();
  const languages = Object.fromEntries(
    Object.entries(languageAlternates(path)).map(([lang, rel]) => [lang, absolute(site, rel)]),
  );
  return routing.locales.map((locale) => ({
    url: absolute(site, localizedPath(locale, path)),
    ...(lastModified ? { lastModified } : {}),
    changeFrequency: path === '' ? 'weekly' : 'monthly',
    priority: path === '' ? 1 : 0.6,
    alternates: { languages },
  }));
}

/** Relu au plus une fois par heure : une API injoignable au build ne retire pas les fiches longtemps. */
export const revalidate = 3600;

const building = () => process.env.NEXT_PHASE === 'phase-production-build';

/**
 * Fiches à indexer. Au build, une API muette laisse un plan sans elles. Ensuite l'échec remonte :
 * Next garde le dernier plan complet et réessaie, au lieu de retirer les fiches pour une heure.
 */
async function speciesEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const res = await fetch(`${API_URL}/species/ids`, { next: { revalidate }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Liste des fiches : ${res.status}`);
    const sheets = (await res.json()) as Array<{ id: number; updatedAt?: string }>;
    return sheets.flatMap(({ id, updatedAt }) => entriesFor(`/species/${id}`, updatedAt));
  } catch (error) {
    if (building()) return [];
    throw error;
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [...PUBLIC_PATHS.flatMap((path) => entriesFor(path)), ...(await speciesEntries())];
}
