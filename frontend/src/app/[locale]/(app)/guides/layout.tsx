import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { seoPageMetadata } from '@/lib/seo';
import { setRequestLocale } from 'next-intl/server';
import { RouteMessages } from '@/components/i18n/RouteMessages';
import { APP_SECTION_MESSAGES } from '@/lib/route-messages';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

/** Guides d'aménagement : publics et indexables. */
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({ locale, path: '/guides', titleKey: 'guidesTitle', descriptionKey: 'guidesDescription' });
}

export default async function GuidesLayout({ children, params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <RouteMessages locale={locale} names={APP_SECTION_MESSAGES['guides']}>
      {children}
    </RouteMessages>
  );
}
