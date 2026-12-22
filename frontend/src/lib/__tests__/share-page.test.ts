const nativeShare = jest.fn();
const isNative = jest.fn(() => false);
jest.mock('@capacitor/share', () => ({ Share: { share: (...args: unknown[]) => nativeShare(...args) } }));
jest.mock('../platform', () => ({ ...jest.requireActual('../platform'), isNative: () => isNative() }));
jest.mock('../../../i18n/routing', () => ({
  routing: { locales: ['fr', 'en', 'es', 'de', 'it', 'pt'], defaultLocale: 'fr' },
}));

import { shareWebPage } from '../share-page';

const page = { locale: 'en', path: '/communaute/publication/p1', title: 'Une publication' };
const copy = jest.fn();
const webShare = jest.fn();
const pointer = (coarse: boolean) =>
  jest.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: coarse && query.includes('coarse') }) as MediaQueryList);

beforeEach(() => {
  jest.restoreAllMocks();
  isNative.mockReturnValue(false);
  nativeShare.mockReset().mockResolvedValue({});
  copy.mockReset().mockResolvedValue(undefined);
  webShare.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
  Object.defineProperty(navigator, 'share', { configurable: true, value: webShare });
});

it('ordinateur : l’adresse publique, dans la langue du lecteur, est copiée', async () => {
  pointer(false);
  await expect(shareWebPage(page)).resolves.toBe('copied');
  expect(copy).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/[^/]+\/en\/communaute\/publication\/p1$/));
  expect(webShare).not.toHaveBeenCalled();
});

it('téléphone : feuille de partage ; la refermer n’est pas un échec', async () => {
  pointer(true);
  await expect(shareWebPage(page)).resolves.toBe('shared');
  webShare.mockRejectedValue(new DOMException('closed', 'AbortError'));
  await expect(shareWebPage(page)).resolves.toBe('cancelled');
  expect(copy).not.toHaveBeenCalled();
});

it('app installée : jamais l’adresse interne de la WebView', async () => {
  isNative.mockReturnValue(true);
  await expect(shareWebPage(page)).resolves.toBe('shared');
  const { url } = nativeShare.mock.calls[0][0];
  expect(url).toMatch(/^https:\/\/.+\/en\/communaute\/publication\/p1$/);
  expect(url).not.toContain('localhost');
});

it('partage refusé puis presse-papiers refusé : échec annoncé', async () => {
  pointer(true);
  webShare.mockRejectedValue(new Error('NotAllowed'));
  copy.mockRejectedValue(new Error('denied'));
  await expect(shareWebPage(page)).resolves.toBe('failed');
});
