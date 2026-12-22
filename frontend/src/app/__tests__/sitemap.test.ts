import { readFileSync } from 'node:fs';
import path from 'node:path';

const load = (shop: boolean) => {
  let urls: string[] = [];
  jest.isolateModules(() => {
    jest.doMock('@/lib/config', () => ({ ...jest.requireActual('@/lib/config'), SHOP_ENABLED: shop }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- relu avec chaque réglage
    urls = (require('../sitemap') as typeof import('../sitemap')).default().map((entry) => entry.url);
  });
  return urls;
};

it('le magasin n’est au plan du site que lorsqu’il est ouvert, dans les six langues', () => {
  expect(load(false).filter((url) => url.endsWith('/magasin'))).toEqual([]);
  expect(load(true).filter((url) => url.endsWith('/magasin'))).toHaveLength(6);
  expect(load(false).filter((url) => url.endsWith('/especes'))).toHaveLength(6);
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
