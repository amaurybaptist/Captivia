import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { GardeFrame } from '@/components/care-share/GardeFrame';
import { RouteMessages } from '@/components/i18n/RouteMessages';
import ErrorBoundary from '@/components/ui/ErrorBoundary';
import { GARDE_MESSAGES } from '@/lib/route-messages';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

/** Page de la personne qui garde : publique, sans la coquille de l'app ni les menus du site. */
export default async function GardeGroupLayout({ children, params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <RouteMessages locale={locale} names={GARDE_MESSAGES}>
      <GardeFrame>
        <ErrorBoundary>{children}</ErrorBoundary>
      </GardeFrame>
    </RouteMessages>
  );
}
