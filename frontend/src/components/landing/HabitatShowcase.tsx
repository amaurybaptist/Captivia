import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { buttonClasses } from '@/components/ui/Button';
import { formatDimensions, formatNeed } from '@/components/habitat/studio/format';
import { grossLitres, isAquatic } from '@/lib/habitat/studio/sizing';
import { HABITAT_SPECIES, getHabitatSpecies, habitatSpeciesName } from '@/lib/habitat/studio/species';
import type { HabitatSpecies } from '@/lib/habitat/studio/types';
import captures from './habitat-captures.json';

/** Cuves montrées : un terrarium et un aquarium, chacun avec les proportions de sa vue (largeur / hauteur). */
const SHOWN = [
  { id: 'leopard', width: 960, height: 697 },
  { id: 'neon', width: 960, height: 741 },
] as const;

const srcSet = (id: string, type: 'avif' | 'webp') => [480, 960].map((w) => `/images/habitat/${id}-${w}.${type} ${w}w`).join(', ');

/**
 * L'atelier d'habitat en tête de la visite : deux vraies scènes, photographiées une fois
 * (scripts/capture-habitat.mjs) pour ne pas charger Three.js ici. Les chiffres sont lus dans les
 * données de l'atelier ; chaque vue ouvre la même cuve dans l'atelier.
 */
export async function HabitatShowcase({ locale }: { locale: string }) {
  const [t, th] = await Promise.all([
    getTranslations({ locale, namespace: 'landing' }),
    getTranslations({ locale, namespace: 'habitatStudio' }),
  ]);

  const factsOf = (species: HabitatSpecies): [string, string | null][] => {
    const { air, water, social } = species;
    const size = captures[species.id as keyof typeof captures];
    const common: [string, string] = [th(species.recommended ? 'dimensions.useRecommended' : 'dimensions.useMinimum'), formatDimensions(locale, size)];
    if (isAquatic(species)) {
      return [
        common,
        [th('figures.gross'), `${new Intl.NumberFormat(locale).format(grossLitres(size))} L`],
        [th('conditions.waterTemp'), formatNeed(locale, water?.tempMin, water?.tempMax, '°C')],
        [t('habitat.group'), social?.groupMin ? t('habitat.groupValue', { count: social.groupMin }) : null],
      ];
    }
    return [
      common,
      [th('conditions.basking'), formatNeed(locale, air?.baskingMin, air?.baskingMax, '°C')],
      [th('conditions.cool'), formatNeed(locale, air?.coolMin, air?.coolMax, '°C')],
      [th('conditions.humidity'), formatNeed(locale, air?.humidityMin, air?.humidityMax, '%')],
    ];
  };

  return (
    <div className="grid gap-8">
      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-8">
          <p className="m-0 flex items-center gap-3 font-mono text-meta text-ink-2">
            <span aria-hidden="true">01</span>
            <span>{t('tour.habitat.label')}</span>
          </p>
          <h3 className="mt-3 mb-0 text-h3 text-ink">{t('tour.habitat.title')}</h3>
          <p className="mt-3 mb-0 max-w-[40rem] text-body text-ink-2">{t('tour.habitat.body', { count: HABITAT_SPECIES.length })}</p>
        </div>
        <div className="lg:col-span-4 lg:justify-self-end">
          {/* Pas de préchargement : l'atelier pèse plus lourd que l'accueil. */}
          <Link href="/habitat" prefetch={false} className={buttonClasses({ variant: 'secondary', className: 'text-center whitespace-normal!' })}>
            {t('tour.habitat.cta')}
          </Link>
        </div>
      </div>

      <ul className="m-0 grid list-none gap-6 p-0 md:grid-cols-2">
        {SHOWN.map(({ id, width, height }) => {
          const species = getHabitatSpecies(id)!;
          const name = habitatSpeciesName(species, locale);
          return (
            <li key={id} className="grid content-start rounded-card border border-line-strong bg-paper">
              <picture className="block px-4 pt-6 sm:px-6">
                <source type="image/avif" srcSet={srcSet(id, 'avif')} sizes="(min-width: 1200px) 530px, (min-width: 768px) 44vw, 88vw" />
                {/* Variantes produites à l'avance : l'optimiseur de next/image est désactivé (export mobile). */}
                <img
                  src={`/images/habitat/${id}-960.webp`}
                  srcSet={srcSet(id, 'webp')}
                  sizes="(min-width: 1200px) 530px, (min-width: 768px) 44vw, 88vw"
                  width={width}
                  height={height}
                  alt={t(`habitat.alt.${id}`)}
                  loading="lazy"
                  decoding="async"
                  className="aspect-[4/3] h-auto w-full object-contain"
                />
              </picture>
              <div className="grid gap-4 px-4 pt-4 pb-5 sm:px-6">
                <h4 className="m-0 font-display text-h4 font-semibold">
                  <Link href={`/habitat?espece=${id}`} prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-accent-text no-underline hover:text-ink">
                    <span className="underline decoration-1 underline-offset-4">{name}</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                  <i lang="la" className="latin block text-ui font-normal text-ink-2">
                    {species.scientificName}
                  </i>
                </h4>
                <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-4">
                  {factsOf(species).map(([label, value]) =>
                    value ? (
                      <div key={label} className="grid content-start gap-0.5">
                        <dt className="text-meta text-ink-2">{label}</dt>
                        <dd className="m-0 font-mono text-ui text-ink">{value}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
