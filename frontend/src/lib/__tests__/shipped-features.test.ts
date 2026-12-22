import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { FEATURES, type ShippedFeature } from '../shipped-features';

const APP = path.join(process.cwd(), 'src/app/[locale]');

/** La page existe-t-elle, quel que soit son groupe de routes ? */
function hasPage(href: string): boolean {
  const groups = readdirSync(APP).filter((name) => name.startsWith('('));
  return ['', ...groups].some((group) => existsSync(path.join(APP, group, href, 'page.tsx')));
}

const withPage = Object.entries(FEATURES as Record<string, ShippedFeature>).filter(([, feature]) => feature.href);

describe('fonctions annoncées', () => {
  it.each(withPage)('%s : interrupteur et page s’accordent', (key, { shipped, href }) => {
    const page = hasPage(href!);
    const advice = page
      ? `${href} est livrée : passez FEATURES.${key}.shipped à true pour que le site l'annonce`
      : `${href} n'existe pas : FEATURES.${key}.shipped doit rester à false`;
    expect(shipped === page ? '' : advice).toBe('');
  });
});
