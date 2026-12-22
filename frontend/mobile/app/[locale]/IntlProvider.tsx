import type { ReactNode } from 'react';
import { getTimeZone } from 'next-intl/server';
import { BundledMessages } from './BundledMessages';

/** App mobile : textes lus dans un fichier par langue, voir `BundledMessages`. */
export async function IntlProvider({ locale, children }: { locale: string; children: ReactNode }) {
  return (
    <BundledMessages locale={locale} timeZone={await getTimeZone()}>
      {children}
    </BundledMessages>
  );
}
