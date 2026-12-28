'use client';

import { placeOf } from '@/lib/place';
import { dangerGroupOf } from '@/lib/dangers/groups';
import { use, useEffect, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api';
import { guidePath } from '@/lib/guides';
import { studioSpeciesId } from '@/lib/habitat/studio/match';
import { isWildSpecies } from '@/content/wild-species';
import { hasEquipment } from '@/lib/equipment';
import { foodOf } from '@/lib/shop/food';
import { authorityOf, groupLabelKey, iucnCategoryOf, speciesDisplayName, speciesGroupOf, speciesRankOf } from '@/lib/species';
import {
  Alert,
  IucnBadge,
  IucnScale,
  IUCN_CATEGORIES,
  SectionHeader,
  Skeleton,
  SkeletonGroup,
  SkeletonText,
  buttonClasses,
  silhouetteKindOf,
  type IucnCategory,
} from '@/components/ui';
import SpeciesTopicLink from '@/components/community/SpeciesTopicLink';
import { DangersLink } from '@/components/dangers/DangersLink';
import { SpeciesName } from '@/components/species/SpeciesName';
import { FerretHealthAlert } from '@/components/species/FerretHealthAlert';
import { SpeciesPhotoFigure } from '@/components/species/SpeciesPhotoFigure';
import { useSpeciesPhoto } from '@/components/species/useSpeciesPhoto';
import { useInitialSheet } from './_components/InitialSheet';
import { ContentNotes } from './_components/parts';
import { ReviewedNote } from './_components/ReviewedNote';
import { SheetProblem } from './_components/SheetProblem';
import {
  BehaviorSection,
  EquipmentSection,
  FeedingSection,
  HabitatSection,
  HealthSection,
  LegislationSection,
  ReproductionSection,
  SourcesSection,
  hasBehavior,
  hasFeeding,
  hasHabitat,
  hasHealth,
  hasReproduction,
  hasSources,
} from './_components/sections';
import { SheetAnchors, SheetToc, type TocEntry } from './_components/SheetToc';
import {
  WildBehaviorSection,
  WildFeedingSection,
  WildHabitatSection,
  WildNotice,
  hasWildBehavior,
  hasWildFeeding,
  hasWildHabitat,
  wildReproduction,
} from './_components/wild';
import type { EquipmentData, HealthData, LegislationData, ReproductionData, SourceRef, SpeciesData, SpeciesSheet } from './_components/types';

type LoadState =
  | { key: string; status: 'ready'; sheet: SpeciesSheet }
  | { key: string; status: 'not_found' }
  | { key: string; status: 'error' };

async function loadSheet(id: string, locale: string): Promise<SpeciesSheet> {
  // La fiche est indispensable ; les sous-ressources sont facultatives (section vide si absentes).
  const optional = <T,>(p: Promise<unknown>) => p.then((v) => (v ?? null) as T | null).catch(() => null);
  const [species, health, legislation, equipment, reproduction] = await Promise.all([
    api.getSpecies(id, locale) as Promise<SpeciesData>,
    optional<HealthData>(api.getSpeciesHealth(id, undefined, locale)),
    optional<LegislationData>(api.getSpeciesLegislation(id)),
    optional<EquipmentData>(api.getRecommendedEquipment(Number(id))),
    optional<ReproductionData>(api.getSpeciesReproduction(id, locale)),
  ]);
  return { species, health, legislation, equipment, reproduction };
}

const isNotFound = (err: unknown) =>
  (err instanceof ApiError && (err.status === 404 || err.status === 400)) || (err instanceof Error && /not found/i.test(err.message));

function SheetSkeleton({ label }: { label: string }) {
  return (
    <div className="cv-container py-6 sm:py-8">
      <SkeletonGroup label={label} className="grid gap-8">
        <Skeleton width="10rem" />
        <div className="grid gap-6 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <Skeleton shape="block" className="aspect-[4/3]" />
          <div className="grid content-start gap-4">
            <Skeleton width="55%" height={36} />
            <Skeleton width="35%" height={22} />
            <Skeleton height={5} />
            <SkeletonText lines={2} />
            <Skeleton shape="block" height={72} />
          </div>
        </div>
        <Skeleton shape="block" height={220} />
        <Skeleton shape="block" height={180} />
      </SkeletonGroup>
    </div>
  );
}

/**
 * Fiche espèce (consultable sans compte, sous la coquille de l'app) : en-tête « planche
 * naturaliste » (photo créditée ou silhouette, n° GBIF, nom, binôme latin, statut UICN), puis
 * les repères pratiques en sections ancrées, sommaire collant en bureau.
 */
export default function SpeciesDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { id } = use(params);
  const t = useTranslations();
  const locale = useLocale();
  const [attempt, setAttempt] = useState(0);
  const initial = useInitialSheet(id, locale);
  const requestKey = `${id}:${locale}:${attempt}`;
  const [state, setState] = useState<LoadState | null>(initial ? { key: requestKey, status: 'ready', sheet: initial.sheet } : null);
  const skipLoad = attempt === 0 && Boolean(initial?.complete);
  const currentSheet = state?.status === 'ready' && state.key === requestKey ? state.sheet.species : null;
  const photo = useSpeciesPhoto(
    id,
    Boolean(currentSheet),
    currentSheet ? { latin: currentSheet.profile?.scientificName || currentSheet.scientificName, commonNameFr: currentSheet.profile?.commonNameFr || currentSheet.canonicalName } : undefined,
  );

  useEffect(() => {
    if (skipLoad) return;
    let cancelled = false;
    loadSheet(id, locale)
      .then((sheet) => {
        if (!cancelled) setState({ key: requestKey, status: 'ready', sheet });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (!isNotFound(err)) console.error('Fiche espèce indisponible :', err);
        // La version du serveur, même incomplète, vaut mieux qu'un message d'erreur.
        setState((current) =>
          current?.key === requestKey && current.status === 'ready' ? current : { key: requestKey, status: isNotFound(err) ? 'not_found' : 'error' },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [id, locale, requestKey, skipLoad]);

  if (!state || state.key !== requestKey) return <SheetSkeleton label={t('species.loading')} />;

  if (state.status !== 'ready') {
    return <SheetProblem onRetry={state.status === 'error' ? () => setAttempt((n) => n + 1) : undefined} />;
  }

  const { species, health, legislation, equipment } = state.sheet;
  const speciesId = Number(species.profile?.speciesId ?? species.key ?? id);
  const latin = species.profile?.scientificName || species.canonicalName || species.scientificName;
  const studioId = studioSpeciesId(latin);
  const wild = isWildSpecies(latin);
  const reproduction = wild ? wildReproduction(state.sheet.reproduction) : state.sheet.reproduction;
  const authority = authorityOf(species.scientificName, latin);
  const display = speciesDisplayName(locale, species.profile?.commonNameFr, latin, species.names);
  const name = display.name;
  const contentLang = locale === 'fr' ? undefined : 'fr';
  const group = speciesGroupOf({ class: species.class, category: species.profile?.category });
  const silhouette = silhouetteKindOf(species.group, species.class, species.profile?.category);
  const groupLabel = group ? t(groupLabelKey(group, silhouette)) : null;
  const rank = speciesRankOf(species.rank, speciesId, latin);
  const iucn = iucnCategoryOf(species.iucnStatus);
  const iucnLabels = Object.fromEntries(IUCN_CATEGORIES.map((c) => [c, t(`species.iucn.${c}`)])) as Record<IucnCategory, string>;
  const distribution = Array.isArray(species.distribution) ? species.distribution.join(', ') : species.distribution?.trim() || null;
  const classification = [species.kingdom, species.phylum, species.class, species.order, species.family, species.genus].filter(Boolean);
  const readyPhoto = photo.status === 'ready' ? photo.photo : null;
  const addHref = `/mes-animaux?addSpecies=${encodeURIComponent(String(speciesId))}&speciesName=${encodeURIComponent(latin)}&speciesLabel=${encodeURIComponent(name)}`;

  // Une race sans repères propres reprend ceux de son espèce : dit section par section.
  const inherited = (section: string) => (species.inheritedFrom?.sections?.includes(section) ? species.inheritedFrom : null);
  const showFeeding = wild ? hasWildFeeding(species.feeding) : hasFeeding(species.feeding);
  const showHabitat = wild ? hasWildHabitat(species.habitat, distribution) : hasHabitat(species.habitat, distribution);
  const showBehavior = wild ? hasWildBehavior(species.behavior) : hasBehavior(species.behavior);
  const showReproduction = hasReproduction(reproduction);
  const showEquipment = !wild && hasEquipment(equipment?.recommendations, latin);
  const showHealth = !wild && hasHealth(health);
  const isShort = !wild && !showFeeding && !hasHabitat(species.habitat, null) && !showBehavior && !health?.editorial?.diseases?.length;

  const sectionSources: Array<SourceRef | string> = [
    ...(species.feeding?.sources ?? []),
    ...(species.habitat?.sources ?? []),
    ...(species.behavior?.sources ?? []),
    ...(showHealth ? (health?.editorial?.sources ?? []) : []),
    ...(reproduction?.sources ?? []),
  ];
  const showSources = hasSources(species, sectionSources, readyPhoto);

  const toc: TocEntry[] = [
    showFeeding && { id: 'alimentation', label: t('species.sections.feeding') },
    showHabitat && { id: 'habitat', label: t(wild ? 'species.wild.habitat' : 'species.sections.habitat') },
    showBehavior && { id: 'comportement', label: t('species.sections.behavior') },
    showHealth && { id: 'sante', label: t('species.sections.health') },
    showReproduction && { id: 'reproduction', label: t('species.sections.reproduction') },
    showEquipment && { id: 'materiel', label: t('species.sections.equipment') },
    { id: 'legislation', label: t('species.sections.legislation') },
    showSources && { id: 'sources', label: t('species.sections.sources') },
  ].filter((e): e is TocEntry => Boolean(e));

  type FactCell = { key: string; label: string; value: ReactNode };
  const cells = ([
    rank && { key: 'rank', label: t('species.facts.rank'), value: t(`species.rank.${rank}`) },
    groupLabel && { key: 'group', label: t('species.facts.group'), value: groupLabel },
    species.family && { key: 'family', label: t('species.facts.family'), value: species.family },
    iucn && { key: 'iucn', label: t('species.facts.iucn'), value: <IucnBadge category={iucn} label={iucnLabels[iucn]} /> },
  ] as Array<FactCell | null | false | ''>).filter((f): f is FactCell => Boolean(f));

  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <nav aria-label={t('species.breadcrumb')} className="text-ui text-ink-2">
        <ol className="m-0 flex list-none flex-wrap items-center gap-2 p-0">
          <li>
            <Link href="/especes" className="cv-hit text-ink-2 underline decoration-1 underline-offset-2 hover:text-ink">
              {t('nav.species')}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-ink">
            <SpeciesName display={display} />
          </li>
        </ol>
      </nav>

      {/* Même en-tête que la fiche d'un animal : la photo, puis le nom sur la teinte de son milieu. */}
      <header data-place={placeOf(silhouette)} className="cv-bleed overflow-hidden rounded-card bg-tint lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="lg:order-2">
          <SpeciesPhotoFigure
            state={photo}
            alt={t('species.photoAlt', { name })}
            fallbackKind={silhouette}
            ratio="4/3"
            priority
            sizes="(min-width: 1024px) 45vw, 100vw"
            className="[&_.cv-photo]:rounded-none sm:max-lg:[&>*:first-child]:aspect-[2/1] [&_figcaption]:px-4 sm:[&_figcaption]:px-6"
          />
        </div>

        <div className="grid min-w-0 content-center gap-5 px-4 pt-4 pb-6 sm:px-6 lg:px-8 lg:py-8">
          <SectionHeader
            title={<SpeciesName display={display} />}
            latin={display.isLatin ? undefined : latin}
            authority={display.isLatin ? undefined : authority}
            marginNote={species.gbifKey ? `GBIF ${species.gbifKey}` : undefined}
            marginLabel={species.gbifKey ? t('species.gbifLabel') : undefined}
            description={species.profile?.description ? <span lang={contentLang}>{species.profile.description}</span> : undefined}
          />
          {species.profile?.description ? <ContentNotes contentLocale="fr" /> : null}
          {wild ? null : (
            <div className="flex flex-wrap gap-2">
              <Link href={addHref} className={buttonClasses({ wrap: true })} data-testid="add-species-animal">
                <Plus size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                {t('species.addAnimal')}
              </Link>
              {studioId ? (
                <Link href={`/habitat?espece=${studioId}`} className={buttonClasses({ variant: 'secondary', wrap: true, className: 'bg-transparent' })}>
                  {t('common.designHabitat')}
                </Link>
              ) : (
                <Link href={guidePath(id)} className={buttonClasses({ variant: 'secondary', wrap: true, className: 'bg-transparent' })}>
                  {t('guides.open')}
                </Link>
              )}
              <DangersLink group={dangerGroupOf(species)} variant="quiet" />
              {species.profile ? <SpeciesTopicLink speciesId={species.profile.speciesId ?? speciesId} /> : null}
            </div>
          )}

          {cells.length > 0 ? (
            <section aria-labelledby="species-facts-title">
              <h2 id="species-facts-title" className="sr-only">
                {t('species.facts.title')}
              </h2>
              <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3">
                {cells.map((cell) => (
                  <div key={cell.key} className="grid content-start gap-0.5 border-t border-line pt-2.5">
                    <dt className="text-ui text-ink-2">{cell.label}</dt>
                    <dd className="m-0 text-body font-semibold break-words text-ink">{cell.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          {classification.length > 1 ? (
            <p className="m-0 text-meta break-words text-ink-2">
              <span className="sr-only">{t('species.classification')} : </span>
              <span lang="la">{classification.join(' › ')}</span>
            </p>
          ) : null}
          <ReviewedNote value={species.lastReviewedAt} />
        </div>
      </header>

      <FerretHealthAlert speciesId={speciesId} />
      <SheetAnchors entries={toc} label={t('species.tocLabel')} />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_13rem] xl:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="grid min-w-0 content-start gap-6">
          {wild ? <WildNotice /> : null}
          {isShort ? (
            <Alert severity="info" title={t(species.outsideCatalog ? 'species.sparse.outsideTitle' : 'species.sparse.title')}>
              <p className="m-0 max-w-prose">{t('species.sparse.body')}</p>
            </Alert>
          ) : null}
          {wild && showFeeding && species.feeding ? <WildFeedingSection feeding={species.feeding} /> : null}
          {wild && showHabitat ? <WildHabitatSection habitat={species.habitat ?? null} distribution={distribution} /> : null}
          {wild && showBehavior && species.behavior ? <WildBehaviorSection behavior={species.behavior} /> : null}
          {!wild && showFeeding && species.feeding ? <FeedingSection feeding={species.feeding} inheritedFrom={inherited('feeding')} food={foodOf({ scientificName: latin, category: species.profile?.category, dietType: species.feeding.dietType })} /> : null}
          {!wild && showHabitat ? <HabitatSection habitat={species.habitat ?? null} distribution={distribution} inheritedFrom={inherited('habitat')} /> : null}
          {!wild && showBehavior && species.behavior ? <BehaviorSection behavior={species.behavior} inheritedFrom={inherited('behavior')} /> : null}
          {showHealth ? <HealthSection health={health} /> : null}
          {showReproduction && reproduction ? <ReproductionSection reproduction={reproduction} /> : null}
          {showEquipment ? <EquipmentSection equipment={equipment} latin={latin} category={species.profile?.category} /> : null}
          <LegislationSection legislation={legislation} latin={latin} euInvasive={species.euInvasive} />
          {showSources ? <SourcesSection species={species} sectionSources={sectionSources} photo={readyPhoto} /> : null}
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-6 grid gap-8">
            <SheetToc entries={toc} label={t('species.tocLabel')} />
            {iucn ? (
              <div className="grid gap-2 border-t border-line pt-4">
                <p className="m-0 text-meta text-ink-2">{t('species.facts.iucn')}</p>
                <IucnScale category={iucn} labels={iucnLabels} aria-label={t('species.facts.iucn')} />
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
