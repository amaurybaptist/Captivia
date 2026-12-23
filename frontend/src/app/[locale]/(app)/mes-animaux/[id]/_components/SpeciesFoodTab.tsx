'use client';

import { useTranslations } from 'next-intl';
import { ExternalLink } from '@/components/ui';
import { isWildSpecies } from '@/content/wild-species';
import { foodOf } from '@/lib/shop/food';
import { FeedingBody, hasFeeding } from '../../../species/[id]/_components/sections';
import { WildFeedingBody } from '../../../species/[id]/_components/wild';
import type { SpeciesData } from '../../../species/[id]/_components/types';
import type { SpeciesFoodProduct } from './types';

const LINK = 'text-ink-2 underline decoration-1 underline-offset-2';

/**
 * Alimentation d'un animal : d'abord les repères sourcés de son espèce. Les produits d'Open Pet
 * Food Facts ne concernent que le chien et le chat (l'API n'en renvoie pour aucun autre) et sont
 * donnés pour ce qu'ils sont, une liste, jamais un conseil.
 */
export default function SpeciesFoodTab({ species, speciesFood }: { species?: SpeciesData | null; speciesFood: SpeciesFoodProduct[] }) {
  const t = useTranslations();
  const feeding = species?.feeding;
  const latin = species?.profile?.scientificName ?? species?.scientificName;
  const wild = isWildSpecies(latin);
  const food = foodOf({ scientificName: latin, category: species?.profile?.category, dietType: feeding?.dietType });
  const products = (speciesFood ?? []).filter((food) => food.product_name || food.name).slice(0, 5);
  return (
    <div className="grid gap-6">
      {hasFeeding(feeding) ? (
        <div className="grid gap-5">
          {wild ? (
            <WildFeedingBody feeding={feeding} />
          ) : (
            <FeedingBody feeding={feeding} inheritedFrom={species?.inheritedFrom?.sections?.includes('feeding') ? species.inheritedFrom : null} food={food} />
          )}
        </div>
      ) : (
        <p className="m-0 max-w-prose text-body text-ink-2">{t('animals.sheet.noFeeding')}</p>
      )}
      {products.length > 0 ? (
        <section aria-labelledby="species-food-products" className="grid gap-2 border-t border-line pt-4">
          <h3 id="species-food-products" className="m-0 font-sans text-ui font-semibold text-ink">
            {t('animals.sheet.foodProducts')}
          </h3>
          <p className="m-0 max-w-prose text-meta text-ink-2">{t('animals.sheet.foodProductsNote')}</p>
          <ul className="m-0 grid list-none divide-y divide-line p-0">
            {products.map((food, idx) => (
              <li key={food.code ?? idx} className="grid gap-0.5 py-2.5">
                <span className="text-ui text-ink">{food.product_name || food.name}</span>
                {food.brands || food.quantity ? <span className="text-meta text-ink-2">{[food.brands, food.quantity].filter(Boolean).join(' · ')}</span> : null}
              </li>
            ))}
          </ul>
          <p className="m-0 font-mono text-meta text-ink-2">
            <ExternalLink href="https://world.openpetfoodfacts.org/" className={LINK}>
              Open Pet Food Facts
            </ExternalLink>
            {' · '}
            <ExternalLink href="https://opendatacommons.org/licenses/odbl/1-0/" rel="license" className={LINK}>
              ODbL
            </ExternalLink>
          </p>
        </section>
      ) : null}
    </div>
  );
}
