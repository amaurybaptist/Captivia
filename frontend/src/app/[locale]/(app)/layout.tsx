import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { AppFrame } from '@/components/frames/AppFrame';
import { RouteMessages } from '@/components/i18n/RouteMessages';
import { appMessageNames } from '@/lib/route-messages';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

/** Couche « application » : les textes de l'app, puis son cadre (`AppFrame`). */
export default async function AppGroupLayout({ children, params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <RouteMessages locale={locale} names={appMessageNames}>
      <AppFrame>{children}</AppFrame>
    </RouteMessages>
  );
}
