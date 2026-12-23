import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../messages/fr.json';

/** Rendu avec les vrais textes français : à utiliser avec `jest.unmock('next-intl')` dans le test. */
export function renderFr(ui: ReactElement) {
  const wrap = (node: ReactElement) => (
    <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
      {node}
    </NextIntlClientProvider>
  );
  const view = render(wrap(ui));
  return { ...view, rerender: (node: ReactElement) => view.rerender(wrap(node)) };
}
