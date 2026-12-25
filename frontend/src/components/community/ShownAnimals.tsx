'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { SpeciesName } from '@/components/species/SpeciesName';
import { Figure } from '@/components/ui';
import { animalSpeciesName, isAllowedMediaUrl, type ShownAnimal } from '@/lib/community';
import { communityTopicPath } from '@/lib/platform';

/** Animaux qu'un membre a choisi de montrer : nom, espèce, et la photo de sa dernière publication. */
export default function ShownAnimals({ animals }: { animals: ShownAnimal[] }) {
  const t = useTranslations('community');
  const locale = useLocale();
  if (animals.length === 0) return null;
  return (
    <section className="grid gap-3" aria-labelledby="animaux-montres">
      <h2 id="animaux-montres" className="m-0 font-display text-h4 font-semibold text-ink">
        {t('member.animals')}
      </h2>
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3">
        {animals.map((animal, index) => {
          const species = <SpeciesName display={animalSpeciesName(animal, locale)} />;
          return (
            <li key={`${animal.name}-${index}`} className="grid content-start gap-2 overflow-hidden rounded-card border border-line bg-surface pb-3 [&_.cv-photo]:rounded-none">
              {animal.photoUrl && isAllowedMediaUrl(animal.photoUrl) ? (
                <Figure userPhoto src={animal.photoUrl} alt="" ratio="4/3" fallbackKind="other" sizes="(min-width: 640px) 220px, 50vw" />
              ) : (
                <Figure alt="" ratio="4/3" fallbackKind="other" />
              )}
              <div className="grid min-w-0 gap-0.5 px-3">
                <span className="text-ui font-semibold text-ink [overflow-wrap:anywhere]">{animal.name}</span>
                {animal.speciesId ? (
                  <Link href={communityTopicPath(animal.speciesId)} className="cv-hit text-meta text-ink-2 underline decoration-line-strong underline-offset-2 hover:text-accent-text">
                    {species}
                  </Link>
                ) : (
                  <span className="text-meta text-ink-2">{species}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
