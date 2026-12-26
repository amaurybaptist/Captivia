import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { RouteMessages } from '@/components/i18n/RouteMessages';
import { APP_SECTION_MESSAGES } from '@/lib/route-messages';
import { seoPageMetadata } from '@/lib/seo';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({ locale, path: '/veterinaires', titleKey: 'vetTitle', descriptionKey: 'vetDescription' });
}

export default async function VetLayout({ children, params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <RouteMessages locale={locale} names={APP_SECTION_MESSAGES['veterinaires']}>{children}</RouteMessages>;
}
