import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { seoPageMetadata } from '@/lib/seo';
import { setRequestLocale } from 'next-intl/server';
import { RouteMessages } from '@/components/i18n/RouteMessages';
import { APP_SECTION_MESSAGES } from '@/lib/route-messages';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

/** Recherche d'espèces de l'app : publique et indexable (point d'entrée vers les fiches). */
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({
    locale,
    path: '/especes',
    titleKey: 'speciesSearchTitle',
    descriptionKey: 'speciesSearchDescription',
  });
}

export default async function SpeciesSearchLayout({ children, params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <RouteMessages locale={locale} names={APP_SECTION_MESSAGES['especes']}>
      {children}
    </RouteMessages>
  );
}
