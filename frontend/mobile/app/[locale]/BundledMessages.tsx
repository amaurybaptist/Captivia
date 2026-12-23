'use client';

import { use, type ReactNode } from 'react';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';

const loaded = new Map<string, Promise<AbstractIntlMessages>>();

/** Une seule promesse par langue : `use` exige la même à chaque rendu. */
function messagesOf(locale: string): Promise<AbstractIntlMessages> {
  let messages = loaded.get(locale);
  if (!messages) {
    messages = import(`../../../messages/${locale}.json`).then((file: { default: AbstractIntlMessages }) => file.default);
    loaded.set(locale, messages);
  }
  return messages;
}

/**
 * Passés en propriété, les textes (180 Ko) seraient écrits trois fois dans chacune des pages exportées,
 * soit plus de 130 Mo dans l'app. Ici, chaque page garde son HTML complet et la langue n'est lue
 * qu'une fois, dans un fichier embarqué. Aucune frontière Suspense au-dessus : le HTML exporté reste
 * affiché jusqu'à l'arrivée des textes.
 */
export function BundledMessages({ locale, timeZone, children }: { locale: string; timeZone: string; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} timeZone={timeZone} messages={use(messagesOf(locale))}>
      {children}
    </NextIntlClientProvider>
  );
}
