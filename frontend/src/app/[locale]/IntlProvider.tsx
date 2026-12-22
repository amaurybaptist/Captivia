import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';

/**
 * Textes de l'interface pour les composants client du site.
 *
 * L'app mobile remplace ce fichier pendant son export (`mobile/app/[locale]/IntlProvider.tsx`) : elle
 * les charge depuis un fichier unique par langue au lieu de les recopier dans chaque page.
 */
export async function IntlProvider({ locale, children }: { locale: string; children: ReactNode }) {
  // Les textes de la landing sont rendus côté serveur : seuls `landing.search` (composant client
  // de recherche) et `landing.photos` (textes alternatifs de `CommonsPhoto`, écrans de compte et
  // essai) sont transmis au navigateur, pour ne pas alourdir chaque page de ~11 Ko.
  const { landing, ...shared } = await getMessages({ locale });
  // `dangersData` (signes, délais, consignes) n'est lu que par la page « Dangers », sur le serveur.
  delete (shared as Record<string, unknown>).dangersData;
  const landingMessages = landing as Record<string, unknown> | undefined;
  const messages = { ...shared, landing: { search: landingMessages?.search, photos: landingMessages?.photos } };
  return <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>;
}
