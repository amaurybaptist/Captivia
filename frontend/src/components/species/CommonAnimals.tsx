'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { AnimalSilhouette, Button, silhouetteKindOf } from '@/components/ui';
import { COMMON_SPECIES, COMMON_SPECIES_FIRST } from '@/content/common-species';
import { curatedSpeciesPhoto } from '@/content/species-photos';
import { speciesPath } from '@/lib/platform';
import { speciesDisplayName } from '@/lib/species';
import { PhotoCredits } from './PhotoCredits';
import { SpeciesName } from './SpeciesName';

/**
 * Accès direct aux animaux courants : noms, photos du site et liens connus d'avance, donc présents
 * dans le HTML et disponibles même quand la recherche ne répond pas.
 */
export function CommonAnimals({ headingId }: { headingId: string }) {
  const t = useTranslations('speciesSearch');
  const locale = useLocale();
  const [all, setAll] = useState(false);
  const items = COMMON_SPECIES.map((species) => ({
    ...species,
    display: speciesDisplayName(locale, species.commonNameFr, species.latin, species.names),
    photo: curatedSpeciesPhoto(species.latin, species.commonNameFr),
  }));
  const hidden = items.length - COMMON_SPECIES_FIRST;
  return (
    <section aria-labelledby={headingId} className="species-explorer__surface grid gap-3">
      <h2 id={headingId} className="m-0 text-h4">
        {t('commonTitle')}
      </h2>
      <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 min-[22rem]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
        {items.map((species, index) => (
          <li key={species.id} className={!all && index >= COMMON_SPECIES_FIRST ? 'hidden' : undefined}>
            <Link
              href={speciesPath(species.id)}
              className="grid min-h-16 grid-cols-[3rem_minmax(0,1fr)] items-center gap-3 rounded-control border border-line bg-surface p-2 text-ink no-underline transition-colors hover:border-line-field hover:bg-sunken"
            >
              <span className="grid size-12 place-items-center overflow-hidden rounded-control bg-sunken text-ink-3">
                {species.photo ? (
                  <picture className="block size-full">
                    {species.photo.sources?.map((source) => <source key={source.type} type={source.type} srcSet={source.srcSet} sizes="3rem" />)}
                    <img src={species.photo.src} srcSet={species.photo.srcSet} sizes="3rem" alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                  </picture>
                ) : (
                  <AnimalSilhouette kind={silhouetteKindOf(species.group)} size={32} />
                )}
              </span>
              <span className="min-w-0 text-ui leading-snug font-medium hyphens-auto break-words">
                <SpeciesName display={species.display} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {all ? null : (
        <Button variant="secondary" wrap className="justify-self-start" onClick={() => setAll(true)}>
          {t('commonMore', { count: hidden })}
        </Button>
      )}
      <PhotoCredits
        entries={items.flatMap(({ id, display, photo }) => (photo ? [{ id, name: <SpeciesName display={display} />, photo }] : []))}
      />
    </section>
  );
}

export default CommonAnimals;
