import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { FRAME_MESSAGES, pickMessages } from '@/lib/route-messages';

/**
 * Textes du cadre pour les composants client du site ; chaque groupe de routes ajoute les siens
 * (`RouteMessages`, listes dans `lib/route-messages`).
 *
 * L'app mobile remplace ce fichier pendant son export (`mobile/app/[locale]/IntlProvider.tsx`) : elle
 * lit tous ses textes dans un fichier unique par langue au lieu de les recopier dans chaque page.
 */
export async function IntlProvider({ locale, children }: { locale: string; children: ReactNode }) {
  const messages = pickMessages(await getMessages({ locale }), FRAME_MESSAGES);
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
