import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { routing } from '../../../../i18n/routing';
import { publishedStoreLinks } from '@/lib/store-links';
import { buildPageMetadata, defaultShareImage, getSiteUrl, localizedPath, SITE_NAME } from '@/lib/seo';
import { Faq, FinalCta, Gallery, Hero, Offer, Paper, Profiles, SearchSection, Tour, Trust } from '@/components/landing/LandingSections';

/**
 * `/inconnu.png` : le middleware laisse passer les adresses à extension, et celle-ci serait prise pour une langue.
 * Refusée avant le rendu, elle reçoit la vraie page 404 (`global-not-found.tsx`) et non un document vide.
 */
export const dynamicParams = false;

type Props = { params: Promise<{ locale: string }> };

/** Accueil : titre complet (sans le suffixe du template), description, carte sociale grand format. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'landing.meta' });
  const base = buildPageMetadata({
    locale,
    path: '',
    description: t('description'),
    image: defaultShareImage(locale, t('ogAlt')),
  });
  return {
    ...base,
    title: { absolute: t('title') },
    openGraph: { ...base.openGraph, title: t('title') },
    twitter: { ...base.twitter, title: t('title') },
  };
}

/** Données structurées : l'éditeur, le site et l'application, avec son offre gratuite. */
function StructuredData({ locale, description, offer }: { locale: string; description: string; offer: string }) {
  const site = getSiteUrl();
  const url = `${site}${localizedPath(locale, '')}`;
  const organization = `${site}/#organization`;
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': organization, name: SITE_NAME, url: site, logo: `${site}/icon.png` },
      { '@type': 'WebSite', '@id': `${site}/#website`, name: SITE_NAME, url: site, inLanguage: [...routing.locales], publisher: { '@id': organization } },
      {
        '@type': 'SoftwareApplication',
        name: SITE_NAME,
        url,
        description,
        inLanguage: locale,
        applicationCategory: 'LifestyleApplication',
        operatingSystem: ['Web', ...publishedStoreLinks().map((store) => store.platform)].join(', '),
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR', description: offer },
        publisher: { '@id': organization },
      },
    ],
  };
  return (
    <script
      type="application/ld+json"
      // JSON sérialisé côté serveur, sans donnée utilisateur ; « < » échappé par précaution.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}

export default async function LandingPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'landing' });

  return (
    <>
      <StructuredData locale={locale} description={t('meta.description')} offer={t('hero.reassurance')} />
      <Hero locale={locale} />
      <Profiles locale={locale} />
      <Paper locale={locale} />
      <Tour locale={locale} />
      <Gallery locale={locale} />
      <Offer locale={locale} />
      <Trust locale={locale} />
      <SearchSection locale={locale} />
      <Faq locale={locale} />
      <FinalCta locale={locale} />
    </>
  );
}
