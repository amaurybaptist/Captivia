import { act, fireEvent, render, screen } from '@testing-library/react';
import { ErrorNotice } from '../ErrorNotice';
import { resetOfflineStatusForTests } from '@/lib/offline/status';

const hardReload = jest.fn();
jest.mock('@/lib/hard-navigate', () => ({ hardReload: () => hardReload() }));
jest.mock('@sentry/nextjs', () => ({ captureException: jest.fn() }));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const chunk = Object.assign(new Error('Failed to load chunk /_next/static/chunks/a.js'), { name: 'ChunkLoadError' });
const network = (online: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
};

beforeEach(() => {
  resetOfflineStatusForTests();
  localStorage.clear();
  hardReload.mockClear();
  network(true);
});

it('erreur ordinaire : le message, la référence, « Réessayer » relance le rendu', () => {
  const reset = jest.fn();
  render(<ErrorNotice error={Object.assign(new Error('x'), { digest: 'abc' })} reset={reset} homeHref="/mes-animaux" />);
  expect(screen.getByRole('heading', { name: 'errors.errorTitle' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'errors.retry' }));
  expect(reset).toHaveBeenCalled();
  expect(hardReload).not.toHaveBeenCalled();
});

it('morceau de l’app introuvable après une publication : une recharge, pas une boucle', () => {
  const first = render(<ErrorNotice error={chunk} reset={jest.fn()} homeHref="/" />);
  expect(hardReload).toHaveBeenCalledTimes(1);
  first.unmount();
  render(<ErrorNotice error={chunk} reset={jest.fn()} homeHref="/" />);
  expect(hardReload).toHaveBeenCalledTimes(1);
});

it('morceau introuvable hors ligne : dit que la page n’est pas disponible, puis recharge au retour du réseau', () => {
  network(false);
  render(<ErrorNotice error={chunk} reset={jest.fn()} homeHref="/mes-animaux" />);
  expect(screen.getByRole('heading', { name: 'offline.pageTitle' })).toBeInTheDocument();
  expect(hardReload).not.toHaveBeenCalled();
  act(() => network(true));
  expect(hardReload).toHaveBeenCalledTimes(1);
});
