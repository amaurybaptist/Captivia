import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import sitemap from '@/app/sitemap';
import { FEATURES, type ShippedFeature } from '../shipped-features';

const APP = path.join(process.cwd(), 'src/app/[locale]');

/** La page existe-t-elle, quel que soit son groupe de routes ? */
function hasPage(href: string): boolean {
  const groups = readdirSync(APP).filter((name) => name.startsWith('('));
  return ['', ...groups].some((group) => existsSync(path.join(APP, group, href, 'page.tsx')));
}

const withPage = Object.entries(FEATURES as Record<string, ShippedFeature>).filter(([, feature]) => feature.href ?? feature.page);

// Plan du site relu comme au build : sans API, les pages du site seules.
beforeAll(() => {
  process.env.NEXT_PHASE = 'phase-production-build';
});
afterAll(() => {
  delete process.env.NEXT_PHASE;
});

describe('fonctions annoncées', () => {
  it.each(withPage)('%s : interrupteur et page s’accordent', (key, { shipped, href, page: witness }) => {
    const address = href ?? witness!;
    const page = hasPage(address);
    const advice = page
      ? `${address} est livrée : passez FEATURES.${key}.shipped à true pour que le site l'annonce`
      : `${address} n'existe pas : FEATURES.${key}.shipped doit rester à false`;
    expect(shipped === page ? '' : advice).toBe('');
  });

  it('le plan du site déclare chaque page publique livrée, et elle seule', async () => {
    const urls = (await sitemap()).map(({ url }) => new URL(url).pathname);
    for (const [, { shipped, href, private: hidden }] of withPage) {
      if (href) expect(urls.includes(href)).toBe(shipped && !hidden);
    }
  });
});
