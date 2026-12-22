import { readFileSync } from 'node:fs';
import path from 'node:path';

// Au build, une API muette ne bloque pas la publication (test plus bas pour la suite).
beforeEach(() => {
  process.env.NEXT_PHASE = 'phase-production-build';
});
afterAll(() => {
  delete process.env.NEXT_PHASE;
});

const load = async (shop: boolean, api: () => Promise<unknown> = () => Promise.reject(new TypeError('Failed to fetch'))) => {
  global.fetch = jest.fn(api) as unknown as typeof fetch;
  let build!: typeof import('../sitemap').default;
  jest.isolateModules(() => {
    jest.doMock('@/lib/config', () => ({ ...jest.requireActual('@/lib/config'), SHOP_ENABLED: shop }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- relu avec chaque réglage
    build = (require('../sitemap') as typeof import('../sitemap')).default;
  });
  return (await build()).map((entry) => entry.url);
};

// Le plan du site est devenu asynchrone : il demande la liste des fiches à l'API.
it('le magasin n’est au plan du site que lorsqu’il est ouvert, dans les six langues', async () => {
  expect((await load(false)).filter((url) => url.endsWith('/magasin'))).toEqual([]);
  expect((await load(true)).filter((url) => url.endsWith('/magasin'))).toHaveLength(6);
  expect((await load(false)).filter((url) => url.endsWith('/especes'))).toHaveLength(6);
});

it('les fiches de l’API y sont dans les six langues ; API injoignable au build, le reste demeure', async () => {
  // Absent de jsdom.
  AbortSignal.timeout ??= () => new AbortController().signal;
  const urls = await load(false, async () => ({ ok: true, json: async () => [{ id: 42, updatedAt: '2026-12-01T00:00:00.000Z' }] }));
  expect(urls.filter((url) => url.endsWith('/species/42'))).toHaveLength(6);
  const without = await load(false);
  expect(without.filter((url) => url.includes('/species/'))).toEqual([]);
  for (const page of ['/especes', '/guides', '/jeu', '/habitat', '/dangers']) expect(without).toContain(`https://captivia.net${page}`);
});

it('site en ligne, API muette ou en erreur : l’échec remonte, Next garde le dernier plan complet', async () => {
  delete process.env.NEXT_PHASE;
  await expect(load(false)).rejects.toThrow('Failed to fetch');
  await expect(load(false, async () => ({ ok: false, status: 503 }))).rejects.toThrow('503');
});

it('les barres du téléphone suivent le thème choisi, même après une navigation', async () => {
  localStorage.setItem('captivia.theme', 'dark');
  document.head.innerHTML = '<meta name="theme-color" content="#f6f3ec">';
  new Function(readFileSync(path.resolve(__dirname, '../../../public/theme-init.js'), 'utf8'))();
  const colors = () => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((meta) => meta.content);
  expect(colors()).toEqual(['#121714']);
  // Next remplace la balise.
  document.head.innerHTML = '<meta name="theme-color" content="#f6f3ec">';
  await new Promise((resolve) => setTimeout(resolve));
  expect(colors()).toEqual(['#121714']);
});
