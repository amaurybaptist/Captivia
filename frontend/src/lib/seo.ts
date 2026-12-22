/**
 * Helpers SEO côté serveur (W4-04) : URL du site, URL localisées, hreflang et métadonnées de page.
 *
 * `localePrefix: 'as-needed'` (cf. i18n/routing.ts) : le français (locale par défaut) n'a pas de
 * préfixe (`/magasin`), les autres langues en ont un (`/en/magasin`). Les URL canoniques et les
 * hreflang suivent exactement ce schéma, sinon next-intl redirigerait (307) depuis `/fr/...`.
 */
import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { routing } from '../../i18n/routing';
import { DEFAULT_SITE_URL, getSiteUrl } from './site-url';

export const SITE_NAME = 'Captivia';

/** Locale OpenGraph (langue_PAYS) pour chaque locale de l'application. */
export const OG_LOCALES: Record<string, string> = {
  fr: 'fr_FR',
  en: 'en_GB',
  es: 'es_ES',
  de: 'de_DE',
  it: 'it_IT',
  pt: 'pt_PT',
};

/** Origine publique du site (sans slash final) : `src/lib/site-url.ts`, partagé avec le client. */
export { DEFAULT_SITE_URL, getSiteUrl };

/**
 * Chemin localisé (relatif à l'origine) d'une page. `path` vaut '' pour l'accueil, sinon '/magasin'.
 */
export function localizedPath(locale: string, path: string): string {
  const clean = path === '/' ? '' : path;
  if (locale === routing.defaultLocale) return clean || '/';
  return `/${locale}${clean}`;
}

/** Table hreflang (chemins relatifs) des 6 locales + x-default (= langue par défaut). */
export function languageAlternates(path: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const l of routing.locales) languages[l] = localizedPath(l, path);
  languages['x-default'] = localizedPath(routing.defaultLocale, path);
  return languages;
}

/** Image de partage d'une page : adresse relative au site, texte alternatif traduit. */
export type ShareImage = { url: string; alt: string };

/** Image par défaut (`src/app/[locale]/og.jpg`), dans la langue de la page. */
export function defaultShareImage(locale: string, alt: string = SITE_NAME): ShareImage {
  return { url: `/${locale}/og.jpg`, alt };
}

type PageMetadataInput = {
  locale: string;
  /**
   * '' pour l'accueil, sinon '/magasin'. Absent dans le layout racine : une page qui ne déclare pas
   * son adresse n'annonce ni canonical ni hreflang, plutôt que ceux de l'accueil.
   */
  path?: string;
  /** Titre déjà traduit (sans le suffixe « · Captivia », ajouté par le template du layout racine). */
  title?: string;
  description?: string;
  /** Page privée ou sans intérêt pour les moteurs : `noindex, nofollow`. */
  noindex?: boolean;
  /** Image de partage propre à la page, en 1200×630 ; sinon celle du site. */
  image?: ShareImage | null;
};

/**
 * Métadonnées communes : canonical, hreflang, OpenGraph, Twitter, robots.
 * Le titre n'est renseigné que s'il est fourni (sinon c'est le titre par défaut du layout racine).
 */
export function buildPageMetadata({
  locale,
  path,
  title,
  description,
  noindex,
  image,
}: PageMetadataInput): Metadata {
  const canonical = path === undefined ? undefined : localizedPath(locale, path);
  const fullTitle = title ? `${title} · ${SITE_NAME}` : undefined;
  // Toujours présente : Next remplace en bloc l'objet `openGraph` du layout, image comprise.
  const images = [{ ...(image ?? defaultShareImage(locale)), width: 1200, height: 630, type: 'image/jpeg' }];

  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(path === undefined ? {} : { alternates: { canonical, languages: languageAlternates(path) } }),
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      ...(canonical ? { url: canonical } : {}),
      locale: OG_LOCALES[locale],
      alternateLocale: routing.locales.filter((l) => l !== locale).map((l) => OG_LOCALES[l]),
      images,
      ...(fullTitle ? { title: fullTitle } : {}),
      ...(description ? { description } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      images,
      ...(fullTitle ? { title: fullTitle } : {}),
      ...(description ? { description } : {}),
    },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
  };
}

type SeoPageInput = {
  locale: string;
  path: string;
  /** Clé du namespace `seo` pour le titre. */
  titleKey: string;
  /** Clé du namespace `seo` pour la description (facultatif). */
  descriptionKey?: string;
  noindex?: boolean;
};

/** Métadonnées d'une page dont titre/description sont des clés du namespace `seo`. */
export async function seoPageMetadata({
  locale,
  path,
  titleKey,
  descriptionKey,
  noindex,
}: SeoPageInput): Promise<Metadata> {
  if (!hasLocale(routing.locales, locale)) return {};
  const [t, tl] = await Promise.all([
    getTranslations({ locale, namespace: 'seo' }),
    getTranslations({ locale, namespace: 'landing.meta' }),
  ]);
  return buildPageMetadata({
    locale,
    path,
    title: t(titleKey),
    description: descriptionKey ? t(descriptionKey) : undefined,
    noindex,
    image: defaultShareImage(locale, tl('ogAlt')),
  });
}
