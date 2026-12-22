import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { RouteMessages } from '@/components/i18n/RouteMessages';
import { ANIMAL_PUBLIC_MESSAGES } from '@/lib/route-messages';

// Page de partage privée par lien : jamais indexée (W0-06).
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function AnimalPublicLayout({ children, params }: Props) {
  const { locale } = await params;
  return (
    <RouteMessages locale={locale} names={ANIMAL_PUBLIC_MESSAGES}>
      {children}
    </RouteMessages>
  );
}
