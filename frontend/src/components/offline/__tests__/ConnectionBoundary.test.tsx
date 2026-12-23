import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ConnectionBoundary } from '../ConnectionBoundary';
import { noteLive, noteServedFromStore, noteWriteRefused, resetOfflineStatusForTests } from '@/lib/offline/status';

jest.unmock('next-intl');
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/fr.json';

let pathname = '/agenda';
jest.mock('@/i18n/navigation', () => ({ usePathname: () => pathname }));
let account: { id: string } | null = null;
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: account }) }));
const keepPages = jest.fn();
jest.mock('@/lib/service-worker', () => ({ keepPagesOffline: (path: string) => keepPages(path) }));

const SAVED_AT = new Date(2026, 11, 21, 18, 5).getTime();
const notice = () => document.querySelector<HTMLElement>('[data-connection]')!;
let mounts = 0;
function Page() {
  useState(() => (mounts += 1));
  return <input aria-label="note" />;
}
const tree = () => (
  <NextIntlClientProvider locale="fr" messages={messages}>
    <ConnectionBoundary>
      <Page />
    </ConnectionBoundary>
  </NextIntlClientProvider>
);
const network = (online: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
};

beforeEach(() => {
  mounts = 0;
  account = { id: 'anna' };
  pathname = '/agenda';
  resetOfflineStatusForTests();
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
  keepPages.mockClear();
});

it('en ligne : rien', () => {
  render(tree());
  expect(notice()).toBeEmptyDOMElement();
});

it('hors ligne : date des données affichées', () => {
  render(tree());
  act(() => network(false));
  expect(notice()).toHaveTextContent('Hors ligne. Ce que vous avez déjà ouvert reste lisible.');
  act(() => noteServedFromStore(SAVED_AT));
  expect(notice()).toHaveTextContent('Hors ligne, données du 21 décembre à 18:05.');
  // Rien à actualiser sans réseau.
  expect(screen.queryByRole('button')).toBeNull();
});

it('API injoignable avec du réseau : la mention est différente et propose d’actualiser', () => {
  render(tree());
  act(() => noteServedFromStore(SAVED_AT));
  expect(notice()).toHaveTextContent('Captivia ne répond pas, données du 21 décembre à 18:05.');
  fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }));
  expect(mounts).toBe(2);
});

it('au retour du réseau, la page se met à jour seule', () => {
  render(tree());
  act(() => network(false));
  act(() => noteServedFromStore(SAVED_AT));
  act(() => {
    network(true);
    noteLive();
  });
  expect(mounts).toBe(2);
  expect(notice()).toBeEmptyDOMElement();
});

it('mais jamais pendant une saisie : le bouton attend', () => {
  render(tree());
  act(() => network(false));
  act(() => noteServedFromStore(SAVED_AT));
  fireEvent.input(screen.getByLabelText('note'), { target: { value: 'Kiwi a mangé' } });
  act(() => {
    network(true);
    noteLive();
  });
  expect(mounts).toBe(1);
  expect(screen.getByLabelText('note')).toHaveValue('Kiwi a mangé');
  expect(notice()).toHaveTextContent('De nouveau en ligne. Données affichées : 21 décembre à 18:05.');
  expect(screen.getByRole('button', { name: 'Actualiser' })).toBeInTheDocument();
});

it('une écriture refusée est dite clairement, à chaque tentative', () => {
  render(tree());
  act(() => network(false));
  act(() => noteWriteRefused());
  expect(screen.getByRole('alert')).toHaveTextContent('Hors ligne : rien n’a été enregistré.');
});

it('la page ouverte est demandée au service worker une fois affichée', () => {
  jest.useFakeTimers();
  render(tree());
  expect(keepPages).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(3000));
  expect(keepPages).toHaveBeenCalledWith(window.location.pathname);
  jest.useRealTimers();
});

it.each([
  ['fin de session', null],
  ['autre compte', { id: 'bruno' }],
])('%s : la page repart de zéro, saisie comprise', (_, next) => {
  const view = render(tree());
  fireEvent.input(screen.getByLabelText('note'), { target: { value: 'Kiwi a mangé' } });
  account = next;
  view.rerender(tree());
  expect(mounts).toBe(2);
  expect(screen.getByLabelText('note')).toHaveValue('');
});

it('la session qui arrive et l’invité devenu compte gardent la page', () => {
  account = null;
  const view = render(tree());
  account = { id: 'anna' };
  view.rerender(tree());
  account = { id: 'anna' };
  view.rerender(tree());
  expect(mounts).toBe(1);
});

it('réseau perdu après l’envoi : demander de vérifier, sans redire l’alerte au retour dans l’app', () => {
  const view = render(tree());
  act(() => noteWriteRefused(true));
  expect(screen.getByRole('alert')).toHaveTextContent('Vérifiez si c’est enregistré avant de recommencer.');
  view.unmount();
  render(tree());
  expect(screen.queryByRole('alert')).toBeNull();
});

it('agenda gardé trop court : le dernier jour connu est dit', () => {
  render(tree());
  act(() => noteServedFromStore(SAVED_AT, '2026-12-30'));
  expect(notice()).toHaveTextContent('données du 21 décembre à 18:05. Agenda connu jusqu’au 30 décembre.');
});

it('sans session, l’adresse d’une fiche n’est pas gardée ; se déconnecter annule l’attente', () => {
  jest.useFakeTimers();
  pathname = '/mes-animaux/12';
  const view = render(tree());
  account = null;
  view.rerender(tree());
  act(() => jest.advanceTimersByTime(5000));
  expect(keepPages).not.toHaveBeenCalled();
  jest.useRealTimers();
});
