'use client';

import { useMemo, type ReactNode } from 'react';
import { NextIntlClientProvider, useLocale, useMessages, type AbstractIntlMessages } from 'next-intl';

/** Ajoute les textes d'un groupe à ceux de son parent ; un espace envoyé en deux parties est réuni. */
export function mergeMessages(parent: AbstractIntlMessages, own: AbstractIntlMessages): AbstractIntlMessages {
  const merged = { ...parent };
  for (const [name, value] of Object.entries(own)) {
    const inherited = merged[name];
    merged[name] = typeof inherited === 'object' && typeof value === 'object' ? { ...inherited, ...value } : value;
  }
  return merged;
}

/** Complète, pour ses enfants, les textes déjà reçus du layout parent. */
export function MessagesScope({ messages, children }: { messages: AbstractIntlMessages; children: ReactNode }) {
  const locale = useLocale();
  const inherited = useMessages();
  const merged = useMemo(() => mergeMessages(inherited, messages), [inherited, messages]);
  return (
    <NextIntlClientProvider locale={locale} messages={merged}>
      {children}
    </NextIntlClientProvider>
  );
}
