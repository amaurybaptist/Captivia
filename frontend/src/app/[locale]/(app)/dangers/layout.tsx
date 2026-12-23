import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { RouteMessages } from '@/components/i18n/RouteMessages';
import { APP_SECTION_MESSAGES } from '@/lib/route-messages';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

/** Textes propres au vérificateur de dangers. */
export default async function DangersLayout({ children, params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <RouteMessages locale={locale} names={APP_SECTION_MESSAGES['dangers']}>
      {children}
    </RouteMessages>
  );
}
