import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { RouteMessages } from '@/components/i18n/RouteMessages';
import { ACCOUNT_DELETION_MESSAGES } from '@/lib/route-messages';
import { seoPageMetadata } from '@/lib/seo';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({
    locale,
    path: '/suppression-compte',
    titleKey: 'accountDeletionTitle',
    descriptionKey: 'accountDeletionDescription',
  });
}

export default async function AccountDeletionLayout({ children, params }: Props) {
  const { locale } = await params;
  return (
    <RouteMessages locale={locale} names={ACCOUNT_DELETION_MESSAGES}>
      {children}
    </RouteMessages>
  );
}
