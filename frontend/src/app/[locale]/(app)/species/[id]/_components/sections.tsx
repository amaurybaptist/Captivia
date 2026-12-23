'use client';

/**
 * Sections de la fiche espèce : alimentation, habitat, comportement, santé, reproduction,
 * réglementation, matériel et sources. Chacune est une carte ancrée (`SheetSection`), ses
 * valeurs chiffrées en mono, ses sources en note. Les corps (`…Body`) servent aussi aux onglets de
 * la fiche animal : un même repère s'y lit de la même façon.
 */
import { useLocale, useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { BuyFood, BuyLink, BuyNote } from '@/components/shop/BuyLinks';
import { petEquipment } from '@/content/pet-equipment';
import { hasEquipment, usefulEquipment } from '@/lib/equipment';
import { habitatSpeciesId } from '@/lib/habitat/studio/match';
import type { Food } from '@/lib/shop/food';
import { aisleOfCategory, equipmentTerm } from '@/lib/shop/terms';
import { photoSourceName, type SpeciesPhoto } from '@/lib/species';
import { Alert, Badge, ExternalLink, LicenseLabel } from '@/components/ui';
import { LegislationByCountry } from '@/components/species/LegislationByCountry';
import { isDomesticTaxon, speciesPlusUrl } from '@/content/legal-sources';
import { EquipmentLine, EquipmentList } from './EquipmentList';
import {
  ContentNotes,
  EditorialValue,
  FactList,
  InkList,
  SheetSection,
  SourceNote,
  formatRange,
  hostOf,
  safeUrl,
  useContentLang,
  valueLabel,
} from './parts';
import type {
  EuInvasiveNotice,
  EquipmentData,
  FoodEntry,
  HealthData,
  InheritedFrom,
  LegislationData,
  ReproductionData,
  SourceRef,
  SpeciesBehavior,
  SpeciesData,
  SpeciesFeeding,
  SpeciesHabitat,
} from './types';

/** Les données de l'atelier pèsent plus que la fiche : chargées seulement pour les espèces qu'il connaît. */
const StudioEquipment = dynamic(() => import('./StudioEquipment'));

const LINK = 'text-accent-text underline decoration-1 underline-offset-2';

/** Mention « à confirmer » : contenu pas encore relu. */
function ToConfirm() {
  const t = useTranslations();
  return (
    <Badge tone="warn" dot title={t('species.review.hint')}>
      {t('species.review.badge')}
    </Badge>
  );
}

const foodLines = (value: FoodEntry[] | string | null | undefined, kind: 'eat' | 'avoid'): string[] => {
  if (!value) return [];
  if (typeof value === 'string') return value.trim() ? [value.trim()] : [];
  return value
    .map((f) =>
      kind === 'avoid'
        ? [f.name, f.reason].filter(Boolean).join(' : ')
        : [f.name, f.frequency, f.notes].filter(Boolean).join(' · '),
    )
    .filter(Boolean);
};

/* ----------------------------------------------------------------------------------------- */

export function hasFeeding(f: SpeciesFeeding | null | undefined): f is SpeciesFeeding {
  return Boolean(
    f && (f.dietType || f.mealFrequency || f.feedingFrequency || f.specificNeeds || foodLines(f.recommendedFoods, 'eat').length || foodLines(f.foodsToAvoid ?? f.avoidedFoods, 'avoid').length),
  );
}

interface FeedingProps {
  feeding: SpeciesFeeding;
  inheritedFrom?: InheritedFrom | null;
  /** Aliment à acheter (`foodOf`) ; rien quand la fiche ne permet pas de le choisir. */
  food?: Food | null;
}

/** Régime, aliments et besoins : le corps de la section, repris par l'onglet « Alimentation » d'un animal. */
export function FeedingBody({ feeding, inheritedFrom, food }: FeedingProps) {
  const t = useTranslations();
  const lang = useContentLang(feeding.locale);
  const eat = foodLines(feeding.recommendedFoods, 'eat');
  const avoid = foodLines(feeding.foodsToAvoid ?? feeding.avoidedFoods, 'avoid');
  const frequency = feeding.mealFrequency || feeding.feedingFrequency;
  return (
    <>
      <ContentNotes contentLocale={feeding.locale} inheritedFrom={inheritedFrom} />
      <FactList
        items={[
          feeding.dietType && { label: t('species.dietType'), value: <EditorialValue group="diet" value={feeding.dietType} lang={lang} /> },
          frequency && { label: t('species.mealFrequency'), value: <EditorialValue group="frequency" value={frequency} lang={lang} /> },
        ]}
      />
      {eat.length > 0 || avoid.length > 0 ? (
        <div className="grid gap-6 sm:grid-cols-2">
          {eat.length > 0 ? (
            <div className="grid content-start gap-2">
              <h3 className="m-0 font-sans text-ui font-semibold text-ink">{t('species.recommendedFoods')}</h3>
              <InkList items={eat} lang={lang} />
            </div>
          ) : null}
          {avoid.length > 0 ? (
            <div className="grid content-start gap-2">
              <h3 className="m-0 font-sans text-ui font-semibold text-ink">{t('species.foodsToAvoid')}</h3>
              <InkList items={avoid} marker="cross" lang={lang} />
            </div>
          ) : null}
        </div>
      ) : null}
      {feeding.specificNeeds ? (
        <div className="grid gap-1">
          <h3 className="m-0 font-sans text-ui font-semibold text-ink">{t('species.specificNeeds')}</h3>
          <p lang={lang} className="m-0 max-w-prose text-body text-ink">
            {feeding.specificNeeds}
          </p>
        </div>
      ) : null}
      <SourceNote sources={feeding.sources} />
      {food ? <BuyFood food={food} /> : null}
    </>
  );
}

export function FeedingSection({ feeding, inheritedFrom, food }: FeedingProps) {
  const t = useTranslations();
  return (
    <SheetSection id="alimentation" title={t('species.sections.feeding')}>
      <FeedingBody feeding={feeding} inheritedFrom={inheritedFrom} food={food} />
    </SheetSection>
  );
}

/* ----------------------------------------------------------------------------------------- */

export function hasHabitat(h: SpeciesHabitat | null | undefined, distribution: string | null): boolean {
  return Boolean(
    distribution ||
      (h &&
        (h.habitatType || h.tempMin != null || h.tempMax != null || h.humidityMin != null || h.humidityMax != null || h.minSpaceSize || h.spaceRequirements || h.lightNeeds || h.lighting || h.activityEnrichment || h.enrichment)),
  );
}

export function HabitatSection({
  habitat,
  distribution,
  inheritedFrom,
}: {
  habitat: SpeciesHabitat | null;
  distribution: string | null;
  inheritedFrom?: InheritedFrom | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const h = habitat ?? {};
  const lang = useContentLang(h.locale);
  const temperature = formatRange(locale, h.tempMin, h.tempMax, '°C');
  const humidity = formatRange(locale, h.humidityMin, h.humidityMax, '%');
  const space = h.minSpaceSize || h.spaceRequirements;
  const spaceIsFigure = Boolean(space && space.length <= 30);
  const light = h.lightNeeds || h.lighting;
  const enrichment = h.activityEnrichment || h.enrichment;
  return (
    <SheetSection id="habitat" title={t('species.sections.habitat')}>
      {habitat ? <ContentNotes contentLocale={h.locale} inheritedFrom={inheritedFrom} /> : null}
      <FactList
        items={[
          h.habitatType && { label: t('species.habitatType'), value: <EditorialValue group="habitat" value={h.habitatType} lang={lang} /> },
          temperature && { label: t('species.temperature'), value: temperature, mono: true },
          humidity && { label: t('species.humidity'), value: humidity, mono: true },
          space && { label: t('species.spaceRequirements'), value: space, mono: spaceIsFigure, wide: !spaceIsFigure, lang },
          light && { label: t('species.lighting'), value: light, wide: true, lang },
          enrichment && { label: t('species.enrichment'), value: enrichment, wide: true, lang },
          h.hygieneNotes && { label: t('species.hygiene'), value: h.hygieneNotes, wide: true, lang },
          h.costEstimate && { label: t('species.cost'), value: <EditorialValue group="cost" value={h.costEstimate} lang={lang} /> },
          distribution && { label: t('species.distribution'), value: distribution, wide: true },
        ]}
      />
      <SourceNote sources={h.sources} />
    </SheetSection>
  );
}

/* ----------------------------------------------------------------------------------------- */

export function hasBehavior(b: SpeciesBehavior | null | undefined): b is SpeciesBehavior {
  return Boolean(b && (b.generalBehavior || b.sociability || b.difficultyLevel || b.difficulty || b.compatibilityWithChildren || b.compatibilityWithOtherAnimals || b.compatibility));
}

export function BehaviorSection({ behavior, inheritedFrom }: { behavior: SpeciesBehavior; inheritedFrom?: InheritedFrom | null }) {
  const t = useTranslations();
  const lang = useContentLang(behavior.locale);
  const difficulty = behavior.difficultyLevel || behavior.difficulty;
  const others = behavior.compatibilityWithOtherAnimals || behavior.compatibility;
  return (
    <SheetSection id="comportement" title={t('species.sections.behavior')}>
      <ContentNotes contentLocale={behavior.locale} inheritedFrom={inheritedFrom} />
      {behavior.generalBehavior ? (
        <p lang={lang} className="m-0 max-w-prose text-body text-ink">
          {behavior.generalBehavior}
        </p>
      ) : null}
      <FactList
        items={[
          behavior.sociability && { label: t('species.sociability'), value: <EditorialValue group="sociability" value={behavior.sociability} lang={lang} /> },
          difficulty && { label: t('species.difficultyLevel'), value: <EditorialValue group="difficulty" value={difficulty} lang={lang} /> },
          behavior.compatibilityWithChildren && { label: t('species.withChildren'), value: behavior.compatibilityWithChildren, wide: true, lang },
          others && { label: t('species.withOtherAnimals'), value: others, wide: true, lang },
        ]}
      />
      <SourceNote sources={behavior.sources} />
    </SheetSection>
  );
}

/* ----------------------------------------------------------------------------------------- */

/** Maladies fréquentes et signes à surveiller ; repris par l'onglet « Santé » d'un animal. */
export function HealthBody({ health }: { health: HealthData | null }) {
  const t = useTranslations();
  const lang = useContentLang(health?.editorial?.contentLocale);
  const diseases = health?.editorial?.diseases ?? [];
  const needsReview = Boolean(health?.needsReview || health?.editorial?.needsReview);
  if (diseases.length === 0) return <p className="m-0 max-w-prose text-body text-ink-2">{t('species.noHealthData')}</p>;
  return (
    <>
      <ContentNotes contentLocale={health?.editorial?.contentLocale} inheritedFrom={health?.inheritedFrom} />
      {needsReview ? <p className="m-0 text-ui text-ink-2">{t('species.review.health')}</p> : null}
      <ul className="m-0 grid list-none divide-y divide-line p-0">
        {diseases.map((disease, i) => (
          <li key={`${disease.name}-${i}`} className="grid gap-3 py-4 first:pt-1 last:pb-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 lang={lang} className="m-0 font-display text-h4 font-semibold text-ink">
                {disease.name}
              </h3>
              {disease.needsReview ? <ToConfirm /> : null}
            </div>
            <FactList
              items={[
                disease.symptoms && { label: t('species.symptoms'), value: disease.symptoms, wide: true, lang },
                disease.prevention && { label: t('species.prevention'), value: disease.prevention, lang },
                disease.whenToConsult && { label: t('species.whenToConsult'), value: disease.whenToConsult, lang },
              ]}
            />
          </li>
        ))}
      </ul>
      <SourceNote sources={health?.editorial?.sources} />
    </>
  );
}

/** Articles PubMed, repliés : utiles à un vétérinaire, illisibles pour la plupart des lecteurs. */
function ProfessionalReading({ health }: { health: HealthData | null }) {
  const t = useTranslations();
  const locale = useLocale();
  const articles = (health?.pubmed ?? []).filter((a) => a?.title);
  if (articles.length === 0) return null;
  return (
    <details className="group border-t border-line pt-2">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-ui font-medium text-ink-2 hover:text-ink">
        {t('species.forProfessionals', { count: articles.length })}
      </summary>
      <p className="mt-1 mb-3 text-meta text-ink-2">{t('species.pubmedNote')}</p>
      <ul className="m-0 grid list-none gap-3 p-0">
        {articles.map((article) => {
          const href = safeUrl(article.url);
          // Titres PubMed : en anglais, annoncés comme tels aux lecteurs d'écran (`lang="en"`).
          return (
            <li key={article.pmid} className="grid gap-0.5">
              {href ? (
                <ExternalLink href={href} lang="en" className={LINK}>
                  {article.title}
                  <span className="sr-only" lang={locale}>
                    {' '}
                    {t('plans.newTab')}
                  </span>
                </ExternalLink>
              ) : (
                <span lang="en" className="text-ink">
                  {article.title}
                </span>
              )}
              <span className="font-mono text-meta text-ink-2">{[article.journal, article.pubDate, `PMID ${article.pmid}`].filter(Boolean).join(' · ')}</span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** Vrai si la section santé a quelque chose à dire ; sinon la fiche courte le dit une seule fois. */
export function hasHealth(health: HealthData | null): boolean {
  return Boolean(health?.editorial?.diseases?.length || health?.pubmed?.some((a) => a?.title));
}

export function HealthSection({ health }: { health: HealthData | null }) {
  const t = useTranslations();
  return (
    <SheetSection id="sante" title={t('species.sections.health')}>
      <Alert severity="info" title={t('disclaimers.health')} />
      <HealthBody health={health} />
      <ProfessionalReading health={health} />
    </SheetSection>
  );
}

/* ----------------------------------------------------------------------------------------- */

export function hasReproduction(r: ReproductionData | null | undefined): r is ReproductionData {
  return Boolean(
    r &&
      (r.season || r.gestationDays != null || r.incubationDays != null || r.litterSizeMin != null || r.litterSizeMax != null || r.sexualMaturityMonths != null || r.breedingDifficulty || r.notes),
  );
}

const BREEDING_KEYS: Record<string, 'easy' | 'moderate' | 'advanced'> = {
  facile: 'easy',
  easy: 'easy',
  modere: 'moderate',
  moderate: 'moderate',
  avance: 'advanced',
  advanced: 'advanced',
};

export function ReproductionSection({ reproduction: r }: { reproduction: ReproductionData }) {
  const t = useTranslations();
  const locale = useLocale();
  const nf = new Intl.NumberFormat(locale);
  const litter =
    r.litterSizeMin != null || r.litterSizeMax != null
      ? r.litterSizeMin != null && r.litterSizeMax != null && r.litterSizeMin !== r.litterSizeMax
        ? `${nf.format(r.litterSizeMin)}–${nf.format(r.litterSizeMax)}`
        : nf.format((r.litterSizeMin ?? r.litterSizeMax) as number)
      : null;
  const difficulty = r.breedingDifficulty ? BREEDING_KEYS[r.breedingDifficulty.toLowerCase()] : undefined;
  const lang = useContentLang(r.locale);
  // Un animal ovipare n'a pas de portée : même donnée, autre nom.
  const litterLabel = r.incubationDays != null ? t('species.reproduction.clutchSize') : t('species.reproduction.litterSize');
  return (
    <SheetSection id="reproduction" title={t('species.sections.reproduction')}>
      <ContentNotes contentLocale={r.season || r.notes ? r.locale : locale} inheritedFrom={r.inheritedFrom} />
      <FactList
        items={[
          r.season && { label: t('species.reproduction.season'), value: r.season, lang },
          r.gestationDays != null && { label: t('species.reproduction.gestation'), value: t('species.units.days', { count: r.gestationDays }), mono: true },
          r.incubationDays != null && { label: t('species.reproduction.incubation'), value: t('species.units.days', { count: r.incubationDays }), mono: true },
          litter && { label: litterLabel, value: litter, mono: true },
          r.sexualMaturityMonths != null && {
            label: t('species.reproduction.sexualMaturity'),
            value: t('species.units.months', { count: r.sexualMaturityMonths }),
            mono: true,
          },
          r.breedingDifficulty && {
            label: t('species.reproduction.difficulty'),
            value: difficulty ? t(`species.reproduction.${difficulty}`) : r.breedingDifficulty,
          },
          r.notes && { label: t('species.reproduction.notes'), value: r.notes, wide: true, lang },
        ]}
      />
      <SourceNote sources={r.sources} />
    </SheetSection>
  );
}

/* ----------------------------------------------------------------------------------------- */

/** Espèce exotique envahissante de l'Union : le texte officiel, sa date, jamais un verdict de Captivia. */
export function EuInvasiveAlert({ notice }: { notice: { version: string; url: string } }) {
  const t = useTranslations();
  const locale = useLocale();
  const version = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(notice.version));
  return (
    <Alert severity="warning" title={t('species.euInvasive.title')}>
      <p className="m-0 max-w-prose">{t('species.euInvasive.body')}</p>
      <p className="m-0">
        <ExternalLink href={notice.url} className={LINK}>
          {t('species.euInvasive.link', { date: version })}
        </ExternalLink>
      </p>
    </Alert>
  );
}

interface LegislationProps {
  legislation: LegislationData | null;
  latin?: string;
  /** Avis de la fiche : une espèce hors catalogue n'a pas de données légales, mais peut être sur la liste. */
  euInvasive?: EuInvasiveNotice | null;
}

/** Réglementation : ce que disent les textes cités, le pays de la personne d'abord, puis où confirmer. */
export function LegislationBody({ legislation, latin, euInvasive }: LegislationProps) {
  const t = useTranslations();
  const invasive = legislation?.euInvasive ?? euInvasive;
  return (
    <>
      {invasive ? <EuInvasiveAlert notice={invasive} /> : null}
      <LegislationByCountry items={legislation?.editorial ?? []} />
      {latin && !isDomesticTaxon(latin) ? (
        <p className="m-0 text-ui">
          <ExternalLink href={speciesPlusUrl(latin)} className={LINK}>
            {t('species.law.speciesPlus', { name: latin })}
          </ExternalLink>
        </p>
      ) : null}
    </>
  );
}

export function LegislationSection(props: LegislationProps) {
  const t = useTranslations();
  return (
    <SheetSection id="legislation" title={t('species.sections.legislation')}>
      <LegislationBody {...props} />
    </SheetSection>
  );
}

/* ----------------------------------------------------------------------------------------- */

interface EquipmentProps {
  equipment: EquipmentData | null | undefined;
  /** Nom scientifique : l'atelier d'habitat et les listes sourcées en disent plus que le serveur. */
  latin: string | null | undefined;
  /** Catégorie de la fiche (`reptile`…) : « gamelle » ne se cherche pas de même pour un chien et un serpent. */
  category?: string | null;
}

/**
 * Liste de matériel et où l'acheter ; reprise par l'onglet « Matériel » d'un animal. La plus précise
 * l'emporte : celle de l'atelier, puis celle de `content/pet-equipment.ts`, puis celle du serveur.
 */
export function EquipmentBody({ equipment, latin, category }: EquipmentProps) {
  const t = useTranslations();
  const locale = useLocale();
  const studioId = habitatSpeciesId(latin);
  if (studioId) return <StudioEquipment id={studioId} />;
  const pet = petEquipment(latin);
  if (pet) {
    return (
      <>
        <EquipmentList>
          {pet.items.map(({ key, term }) => {
            const label = t(`species.equipmentItems.${key}`);
            return (
              <EquipmentLine key={key} label={label}>
                <BuyLink term={term} item={label} aisle={pet.aisle} />
              </EquipmentLine>
            );
          })}
        </EquipmentList>
        <BuyNote aisle={pet.aisle} />
        <SourceNote sources={[{ url: pet.source }]} />
      </>
    );
  }
  const items = usefulEquipment(equipment?.recommendations);
  const aisle = aisleOfCategory(category);
  const terms = items.map((rec) => equipmentTerm(rec.category, items, aisle));
  return (
    <>
      <EquipmentList>
        {items.map((rec, at) => {
          const label = rec.labelKey ? t(`species.equipmentItems.${rec.labelKey}`) : rec.label;
          return (
            <EquipmentLine key={rec.id} label={label} lang={rec.labelKey || locale === 'fr' ? undefined : 'fr'} amount={valueLabel(t, 'size', rec.size)}>
              <BuyLink term={terms[at]} item={label} aisle={aisle} />
            </EquipmentLine>
          );
        })}
      </EquipmentList>
      {terms.some(Boolean) ? <BuyNote aisle={aisle} /> : null}
      <SourceNote sources={equipment?.sources} />
    </>
  );
}

export function EquipmentSection(props: EquipmentProps) {
  const t = useTranslations();
  if (!hasEquipment(props.equipment?.recommendations, props.latin)) return null;
  return (
    <SheetSection id="materiel" title={t('species.sections.equipment')}>
      <EquipmentBody {...props} />
    </SheetSection>
  );
}

/* ----------------------------------------------------------------------------------------- */

const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
const CC_BY_SA = 'https://creativecommons.org/licenses/by-sa/4.0/';

/**
 * Attribution exigée par la source d'une description : Wikipédia publie sous CC BY-SA (le texte est
 * un résumé, donc « adapté »), Wikidata sous CC0.
 */
function descriptionOrigin(url: string): { name: string; license: string; licenseUrl: string } | null {
  const host = hostOf(url) ?? '';
  const wikipedia = /^(\w+)\.wikipedia\.org$/.exec(host);
  if (wikipedia) return { name: `Wikipedia (${wikipedia[1]})`, license: 'CC BY-SA 4.0', licenseUrl: CC_BY_SA };
  if (host === 'wikidata.org') return { name: 'Wikidata', license: 'CC0 1.0', licenseUrl: CC0 };
  return null;
}

/** Toutes les sources de la fiche, dédoublonnées, avec les attributions exigées par les licences. */
export function SourcesSection({
  species,
  sectionSources,
  photo,
}: {
  species: SpeciesData;
  sectionSources: Array<SourceRef | string>;
  photo: SpeciesPhoto | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const description = species.profile?.description ? safeUrl(species.profile.sourceUrl) : null;
  const origin = description ? descriptionOrigin(description) : null;
  const translatedName = locale !== 'fr' && Boolean(species.names?.[locale]);
  const seen = new Set<string>();
  const references: Array<{ url: string; title: string }> = [];
  for (const raw of sectionSources) {
    const ref = typeof raw === 'string' ? { url: raw } : raw;
    const url = safeUrl(ref.url);
    if (!url || seen.has(url) || url === description) continue;
    seen.add(url);
    references.push({ url, title: ref.title?.trim() || hostOf(url) || url });
  }
  const licenseClass = 'text-ink-2 underline decoration-1 underline-offset-2';

  return (
    <SheetSection id="sources" title={t('species.sections.sources')}>
      <ul className="m-0 grid list-none gap-3 p-0 text-ui text-ink">
        {description ? (
          <li className="grid gap-0.5">
            <span className="text-meta text-ink-2">{t('species.sourceLabels.description')}</span>
            <span>
              <ExternalLink href={description} className={LINK}>
                {origin ? t('species.sourceLabels.adaptedFrom', { name: origin.name }) : hostOf(description)}
              </ExternalLink>
              {origin ? (
                <span className="font-mono text-meta text-ink-2">
                  {' · '}
                  <ExternalLink href={origin.licenseUrl} rel="license" className={licenseClass}>
                    {origin.license}
                  </ExternalLink>
                </span>
              ) : null}
            </span>
          </li>
        ) : null}
        {species.gbifKey ? (
          <li className="grid gap-0.5">
            <span className="text-meta text-ink-2">{t('species.sourceLabels.taxonomy')}</span>
            <span>
              <ExternalLink href={`https://www.gbif.org/species/${species.gbifKey}`} className={LINK}>
                {t('species.sourceLabels.gbifBackbone')}
              </ExternalLink>
              <span className="font-mono text-meta text-ink-2"> · GBIF {species.gbifKey}</span>
            </span>
          </li>
        ) : null}
        {translatedName ? (
          <li className="grid gap-0.5">
            <span className="text-meta text-ink-2">{t('species.sourceLabels.names')}</span>
            <span>
              <ExternalLink href="https://www.wikidata.org/" className={LINK}>
                Wikidata
              </ExternalLink>
              <span className="font-mono text-meta text-ink-2">
                {' · '}
                <ExternalLink href={CC0} rel="license" className={licenseClass}>
                  CC0 1.0
                </ExternalLink>
              </span>
            </span>
          </li>
        ) : null}
        {photo ? (
          <li className="grid gap-0.5">
            <span className="text-meta text-ink-2">{t('species.sourceLabels.photo')}</span>
            <span>
              <ExternalLink href={photo.sourceUrl} className={LINK}>
                {photo.author}
              </ExternalLink>
              <span className="font-mono text-meta text-ink-2">
                {' · '}
                <ExternalLink href={photo.license.url} rel="license" className={licenseClass}>
                  <LicenseLabel license={photo.license.label} />
                </ExternalLink>
                {' · '}
                {t('species.sourceLabels.via', { name: photoSourceName(photo) })}
              </span>
            </span>
          </li>
        ) : null}
        {references.length > 0 ? (
          <li className="grid gap-1.5">
            <span className="text-meta text-ink-2">{t('species.sourceLabels.references')}</span>
            <ol className="m-0 grid list-none gap-1.5 p-0">
              {references.map((ref, i) => (
                <li key={ref.url} className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-baseline gap-2">
                  <span className="font-mono text-meta text-ink-2">{String(i + 1).padStart(2, '0')}</span>
                  <span className="min-w-0">
                    <ExternalLink href={ref.url} className={`${LINK} break-words`}>
                      {ref.title}
                    </ExternalLink>
                    <span className="font-mono text-meta text-ink-2"> · {hostOf(ref.url)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </li>
        ) : null}
      </ul>
    </SheetSection>
  );
}

/** Vrai si la fiche a au moins une source à citer. */
export function hasSources(species: SpeciesData, sectionSources: Array<SourceRef | string>, photo: SpeciesPhoto | null): boolean {
  return Boolean((species.profile?.description && species.profile.sourceUrl) || species.gbifKey || photo || sectionSources.length > 0);
}
