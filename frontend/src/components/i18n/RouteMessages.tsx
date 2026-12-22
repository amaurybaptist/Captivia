import type { ReactNode } from 'react';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { pickMessages } from '@/lib/route-messages';
import { MessagesScope } from './MessagesScope';

type Props = {
  locale: string;
  /** Espaces de noms du groupe (`lib/route-messages`), ou leur calcul depuis le catalogue. */
  names: string[] | ((all: AbstractIntlMessages) => string[]);
  children: ReactNode;
};

/** Envoie au navigateur les textes propres à un groupe de routes, en plus de ceux du layout racine. */
export async function RouteMessages({ locale, names, children }: Props) {
  const all = await getMessages({ locale });
  const wanted = typeof names === 'function' ? names(all) : names;
  return <MessagesScope messages={pickMessages(all, wanted)}>{children}</MessagesScope>;
}
