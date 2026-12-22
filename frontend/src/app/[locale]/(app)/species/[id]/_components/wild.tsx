'use client';

/**
 * Fiche d'un animal sauvage (`content/wild-species.ts`) : son régime, son milieu et ses mœurs dans la
 * nature. Rations, installation, matériel, difficulté et soins à la maison n'y paraissent pas, même
 * quand la base en contient : l'animal ne vit pas chez un particulier.
 */
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Alert } from '@/components/ui';
import { ContentNotes, EditorialValue, FactList, InkList, SheetSection, SourceNote, useContentLang, valueKey } from './parts';
import type { ReproductionData, SpeciesBehavior, SpeciesFeeding, SpeciesHabitat } from './types';

export function WildNotice() {
  const t = useTranslations('species.wild');
  return (
    <Alert severity="info" title={t('title')}>
      <p className="m-0 max-w-prose">{t('body')}</p>
      <p className="mt-2 mb-0 max-w-prose">
        {t.rich('caretaker', {
          link: (chunks) => (
            <Link href="/mes-animaux" className="text-accent-text underline decoration-1 underline-offset-2">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </Alert>
  );
}

const foodNames = (feeding: SpeciesFeeding | null | undefined): string[] => {
  const foods = feeding?.recommendedFoods;
  return Array.isArray(foods) ? foods.map((food) => food.name).filter((name): name is string => Boolean(name)) : [];
};

/** Milieu décrit par la fiche ; un texte d'enclos ou de terrarium n'en est pas un. */
const wildHome = (habitat: SpeciesHabitat | null | undefined) => (habitat?.habitatType === 'libre' ? habitat.minSpaceSize?.trim() || null : null);

export const hasWildFeeding = (feeding: SpeciesFeeding | null | undefined): feeding is SpeciesFeeding =>
  Boolean(feeding && (feeding.dietType || foodNames(feeding).length));

export const hasWildHabitat = (habitat: SpeciesHabitat | null | undefined, distribution: string | null) => Boolean(distribution || wildHome(habitat));

export const hasWildBehavior = (behavior: SpeciesBehavior | null | undefined): behavior is SpeciesBehavior =>
  Boolean(behavior && (behavior.generalBehavior || behavior.sociability));

/** Reproduction dans la nature : sans difficulté d'élevage ni note destinée à l'éleveur. */
export const wildReproduction = (reproduction: ReproductionData | null): ReproductionData | null =>
  reproduction && { ...reproduction, breedingDifficulty: null, notes: null };

/** Régime et proies dans la nature, sans ration : aussi l'onglet « Alimentation » d'un animal suivi. */
export function WildFeedingBody({ feeding }: { feeding: SpeciesFeeding }) {
  const t = useTranslations('species');
  const lang = useContentLang(feeding.locale);
  const foods = foodNames(feeding);
  return (
    <>
      <ContentNotes contentLocale={feeding.locale} />
      <FactList items={[feeding.dietType && { label: t('dietType'), value: <EditorialValue group="diet" value={feeding.dietType} lang={lang} /> }]} />
      {foods.length > 0 ? (
        <div className="grid content-start gap-2">
          <h3 className="m-0 font-sans text-ui font-semibold text-ink">{t('wild.foods')}</h3>
          <InkList items={foods} lang={lang} />
        </div>
      ) : null}
      <SourceNote sources={feeding.sources} />
    </>
  );
}

export function WildFeedingSection({ feeding }: { feeding: SpeciesFeeding }) {
  const t = useTranslations('species');
  return (
    <SheetSection id="alimentation" title={t('sections.feeding')}>
      <WildFeedingBody feeding={feeding} />
    </SheetSection>
  );
}

export function WildHabitatSection({ habitat, distribution }: { habitat: SpeciesHabitat | null; distribution: string | null }) {
  const t = useTranslations('species');
  const lang = useContentLang(habitat?.locale);
  const home = wildHome(habitat);
  return (
    <SheetSection id="habitat" title={t('wild.habitat')}>
      {home ? (
        <>
          <ContentNotes contentLocale={habitat?.locale} />
          <p lang={lang} className="m-0 max-w-prose text-body text-ink">
            {home}
          </p>
        </>
      ) : null}
      <FactList items={[distribution && { label: t('distribution'), value: distribution, wide: true }]} />
      {home ? <SourceNote sources={habitat?.sources} /> : null}
    </SheetSection>
  );
}

export function WildBehaviorSection({ behavior }: { behavior: SpeciesBehavior }) {
  const t = useTranslations('species');
  const lang = useContentLang(behavior.locale);
  return (
    <SheetSection id="comportement" title={t('sections.behavior')}>
      <ContentNotes contentLocale={behavior.locale} />
      {behavior.generalBehavior ? (
        <p lang={lang} className="m-0 max-w-prose text-body text-ink">
          {behavior.generalBehavior}
        </p>
      ) : null}
      <FactList
        items={[
          behavior.sociability && {
            label: t('sociability'),
            // « À garder seul » est un conseil d'élevage : ici, on dit qu'il vit seul.
            value: valueKey(behavior.sociability) === 'solitaire' ? t('wild.solitary') : <EditorialValue group="sociability" value={behavior.sociability} lang={lang} />,
          },
        ]}
      />
      <SourceNote sources={behavior.sources} />
    </SheetSection>
  );
}
