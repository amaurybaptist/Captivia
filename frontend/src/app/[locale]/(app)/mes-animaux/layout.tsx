import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { seoPageMetadata } from '@/lib/seo';
import { RouteMessages } from '@/components/i18n/RouteMessages';
import { APP_SECTION_MESSAGES } from '@/lib/route-messages';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({
    locale,
    path: '/mes-animaux',
    titleKey: 'animalsTitle',
    noindex: true,
  });
}

export default async function AnimalsLayout({ children, params }: Props) {
  const { locale } = await params;
  return <RouteMessages locale={locale} names={APP_SECTION_MESSAGES['mes-animaux']}>{children}</RouteMessages>;
}
