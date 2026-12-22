import { readFileSync } from 'node:fs';
import { join } from 'node:path';

jest.unmock('next-intl');
jest.mock('next-intl/server', () => ({
  getTranslations: async ({ namespace }: { namespace?: string }) => (key: string) => (namespace ? `${namespace}.${key}` : key),
  setRequestLocale: () => undefined,
}));

import { generateMetadata } from '@/app/[locale]/(marketing)/animal-public/[slug]/layout';
import robots from '@/app/robots';

const SLUG = 'slug-secret';

describe('page publique d’un animal : moteurs de recherche et aperçus de lien', () => {
  it('métadonnées génériques, jamais indexées', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr', slug: SLUG }) } as never);
    expect(meta.robots).toMatchObject({ index: false });
    expect(JSON.stringify(meta.title)).not.toContain(SLUG);
    expect(JSON.stringify(meta.openGraph?.images)).toContain('/icon-512.png');
  });

  it('aucune lecture de l’animal côté serveur : son nom et sa photo ne peuvent pas fuiter', () => {
    const source = readFileSync(join(__dirname, '../[locale]/(marketing)/animal-public/[slug]/layout.tsx'), 'utf8');
    expect(source).not.toMatch(/getPublicAnimal|fetch\(/);
  });

  it('robots.txt laisse lire le noindex : une page interdite de visite peut rester référencée', () => {
    const rules = [robots().rules].flat();
    expect(JSON.stringify(rules)).not.toContain('animal-public');
    expect(JSON.stringify(rules)).toContain('/mes-animaux');
  });
});
