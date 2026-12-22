import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { routing } from '../../../../../../i18n/routing';
import { API_URL } from '@/lib/config';
import { buildPageMetadata, getSiteUrl, localizedPath } from '@/lib/seo';
import { speciesShareImagePath } from '@/content/species-photos';
import { speciesDisplayName } from '@/lib/species';
import { isWildSpecies } from '@/content/wild-species';
import { InitialSheetProvider } from './_components/InitialSheet';
import type { EquipmentData, HealthData, LegislationData, ReproductionData, SpeciesData, SpeciesSheet } from './_components/types';

/**
 * Gabarit web de la fiche espèce : titre, données structurées et texte de la fiche dans le HTML,
 * lisibles sans JavaScript. Absent de l'app mobile, exportée sans serveur (`scripts/build-mobile.mjs`).
 */
type Props = { children: ReactNode; params: Promise<{ locale: string; id: string }> };

/** Attente maximale : la fiche elle-même, puis ses sections facultatives (relues par la page si besoin). */
const SHEET_TIMEOUT_MS = 3000;
const SECTION_TIMEOUT_MS = 1500;
/** Les fiches changent rarement : cache de données de 24 h. Next n'y garde que les réponses 200. */
const REVALIDATE_SECONDS = 86400;
/** Plus grand identifiant que l'API sait lire (entier PostgreSQL). */
const MAX_SPECIES_ID = 2_147_483_647;

type Lookup<T> = { status: 'ok'; data: T | null } | { status: 'missing' | 'failed' };

/** GET public de l'API ; ne lève jamais d'exception. */
async function readApi<T>(path: string, timeout: number): Promise<Lookup<T>> {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(timeout),
    });
    if (res.status === 404) return { status: 'missing' };
    if (!res.ok) return { status: 'failed' };
    const text = await res.text();
    return { status: 'ok', data: text ? (JSON.parse(text) as T) : null };
  } catch {
    return { status: 'failed' };
  }
}

const localeQuery = (locale: string) => (locale === 'fr' ? '' : `?locale=${locale}`);

/** `cache` : un seul appel par requête pour les métadonnées, le JSON-LD et la page. */
const readSpecies = cache((id: string, locale: string): Promise<Lookup<SpeciesData>> =>
  /^[1-9]\d*$/.test(id) && Number(id) <= MAX_SPECIES_ID ? readApi<SpeciesData>(`/species/${id}${localeQuery(locale)}`, SHEET_TIMEOUT_MS) : Promise.resolve({ status: 'missing' }),
);

async function readSheet(id: string, locale: string, species: SpeciesData): Promise<{ sheet: SpeciesSheet; complete: boolean }> {
  const query = localeQuery(locale);
  const [health, legislation, equipment, reproduction] = await Promise.all([
    readApi<HealthData>(`/species/${id}/health${query}`, SECTION_TIMEOUT_MS),
    readApi<LegislationData>(`/species/${id}/legislation`, SECTION_TIMEOUT_MS),
    readApi<EquipmentData>(`/equipment?speciesId=${id}`, SECTION_TIMEOUT_MS),
    readApi<ReproductionData>(`/species/${id}/reproduction${query}`, SECTION_TIMEOUT_MS),
  ]);
  const data = <T,>(lookup: Lookup<T>) => (lookup.status === 'ok' ? lookup.data : null);
  return {
    sheet: { species, health: data(health), legislation: data(legislation), equipment: data(equipment), reproduction: data(reproduction) },
    complete: [health, legislation, equipment, reproduction].every((lookup) => lookup.status !== 'failed'),
  };
}

function namesOf(species: SpeciesData, locale: string) {
  const scientificName = species.profile?.scientificName || species.canonicalName || species.scientificName;
  const commonName = species.profile?.commonNameFr;
  return { scientificName, commonName, display: speciesDisplayName(locale, commonName, scientificName, species.names) };
}

/** Coupe une description à la fin d'un mot, à la longueur utile d'un résultat de recherche. */
function excerpt(text: string, max = 155): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).replace(/[\s,;:.]+\S*$/, '')}…`;
}

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'seo' });
  const lookup = await readSpecies(id, locale);
  const species = lookup.status === 'ok' ? lookup.data : null;

  if (!species) {
    return buildPageMetadata({
      locale,
      path: `/species/${encodeURIComponent(id)}`,
      title: t('speciesTitle'),
      description: t('speciesFallbackDescription'),
      // Fiche inexistante : ne pas indexer. Panne passagère de l'API : la page reste indexable.
      noindex: lookup.status === 'missing',
    });
  }

  // Même règle que l'écran, avec le nom latin : deux races, deux titres.
  const { scientificName, commonName, display } = namesOf(species, locale);
  const name = display.isLatin ? scientificName : `${display.name} (${scientificName})`;
  const description = locale === 'fr' ? species.profile?.description : null;

  // Image composée quand une photo vérifiée existe ; sinon celle du site.
  const shareImage = scientificName ? speciesShareImagePath(scientificName, commonName) : null;

  return buildPageMetadata({
    locale,
    // Une fiche en double mène à la fiche gardée : c'est elle qui fait référence.
    path: `/species/${species.profile ? (species.key ?? id) : id}`,
    title: name,
    description: description ? excerpt(description) : t(isWildSpecies(scientificName) ? 'speciesWildDescription' : 'speciesDescription', { name: display.name }),
    // Taxon de GBIF hors catalogue : aucun texte à indexer.
    noindex: species.outsideCatalog === true,
    // Image composée quand une photo vérifiée existe ; sinon celle du site.
    image: shareImage ? { url: shareImage, alt: display.name } : null,
  });
}

/** Données structurées schema.org : le taxon (`Taxon`) et le fil d'Ariane. */
function SheetJsonLd({ locale, id, species, home }: { locale: string; id: string; species: SpeciesData; home: string }) {
  const { scientificName, commonName, display } = namesOf(species, locale);
  const url = `${getSiteUrl()}${localizedPath(locale, `/species/${id}`)}`;
  const alternateNames = [...new Set([display.isLatin ? null : display.name, commonName, ...Object.values(species.names ?? {})].filter(Boolean))];
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Taxon',
        name: scientificName,
        ...(alternateNames.length > 0 ? { alternateName: alternateNames } : {}),
        ...(species.rank ? { taxonRank: species.rank.toLowerCase() } : {}),
        url,
        ...(species.gbifKey ? { sameAs: `https://www.gbif.org/species/${species.gbifKey}` } : {}),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: home, item: `${getSiteUrl()}${localizedPath(locale, '/especes')}` },
          { '@type': 'ListItem', position: 2, name: display.name, item: url },
        ],
      },
    ],
  };
  return (
    <script
      type="application/ld+json"
      // JSON sérialisé : « < » échappé pour qu'aucune valeur ne puisse fermer la balise <script>.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}

export default async function SpeciesLayout({ children, params }: Props) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) return children;
  const lookup = await readSpecies(id, locale);
  if (lookup.status === 'missing') notFound();
  const species = lookup.status === 'ok' ? lookup.data : null;
  // API injoignable : la page charge la fiche elle-même et propose de réessayer.
  if (!species) return children;

  const [{ sheet, complete }, t] = await Promise.all([readSheet(id, locale, species), getTranslations({ locale, namespace: 'nav' })]);
  return (
    <InitialSheetProvider value={{ id, locale, sheet, complete }}>
      <SheetJsonLd locale={locale} id={id} species={species} home={t('species')} />
      {children}
    </InitialSheetProvider>
  );
}
