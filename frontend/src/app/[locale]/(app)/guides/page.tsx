'use client';

import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronDown } from 'lucide-react';
import { DangersLink } from '@/components/dangers/DangersLink';
import { GuideChecklist } from '@/components/guides/GuideChecklist';
import { HabitatPlan, parseHabitatDimensions } from '@/components/guides/HabitatPlan';
import { ShopsLink } from '@/components/shop/BuyLinks';
import { SpeciesName } from '@/components/species/SpeciesName';
import { LivingZones } from '@/components/guides/LivingZones';
import { WorkshopGuide, workshopCategory } from '@/components/guides/WorkshopGuide';
import { placeOf } from '@/lib/place';
import { Alert, AnimalSilhouette, Button, Card, ExternalLink, Field, Figure, LoadingPage, SectionHeader, buttonClasses, type SilhouetteKind } from '@/components/ui';
import { GUIDE_SOURCES } from '@/content/habitat-guides';
import { petEquipment } from '@/content/pet-equipment';
import { isWildSpecies } from '@/content/wild-species';
import { foodOf } from '@/lib/shop/food';
import { photoSources } from '@/content/photos';
import { useAuth } from '@/contexts/AuthContext';
import { Link, useRouter } from '@/i18n/navigation';
import { api, type Animal } from '@/lib/api';
import { dangerGroupOf } from '@/lib/dangers/groups';
import { GUIDE_CATEGORIES, guideCategoryForSpecies, guideChoicesForSpecies, guidePath, isGuideCategory, type GuideCategory } from '@/lib/guides';
import { habitatSpeciesId } from '@/lib/habitat/studio/match';
import { getHabitatSpecies } from '@/lib/habitat/studio/species';
import { speciesPath } from '@/lib/platform';
import type { Aisle } from '@/lib/shop/shops';
import { normalizeSpeciesResult, speciesDisplayName, type SpeciesSummary } from '@/lib/species';
import { BehaviorSection, EquipmentSection, FeedingSection, HabitatSection } from '../species/[id]/_components/sections';
import { WildBehaviorSection, WildFeedingSection, WildHabitatSection, WildNotice, hasWildBehavior, hasWildFeeding, hasWildHabitat } from '../species/[id]/_components/wild';
import type { EquipmentData, SpeciesData } from '../species/[id]/_components/types';
import '@/components/guides/guides.css';

type Sheet = { id: string; species: SpeciesData; equipment: EquipmentData | null };

const sourced = (section: { sources?: { url?: string }[] | null } | null | undefined) => Boolean(section?.sources?.some((source) => source.url?.startsWith('https://')));

/**
 * Le matériel propre à l'espèce, tel qu'il a été saisi. Les lignes déduites de la fiche (`habitat-…`)
 * reprennent des phrases entières, « peu d'activité le jour » comprise : la liste du guide les remplace.
 */
const ownEquipment = (equipment: EquipmentData | null): EquipmentData | null => {
  const recommendations = equipment?.recommendations?.filter((entry) => !entry.id.startsWith('habitat-')) ?? [];
  return recommendations.length > 0 ? { ...equipment, recommendations } : null;
};

function GuideView() {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const { token } = useAuth();
  const requestedCategory = params.get('category');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [animals, setAnimals] = useState<{ token: string; items: Animal[] } | null>(null);
  const [animalError, setAnimalError] = useState(false);
  const [text, setText] = useState('');
  const [results, setResults] = useState<SpeciesSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const groupGuide = useRef<HTMLElement>(null);

  const personalAnimals = token && animals?.token === token ? animals.items : [];
  // Une seule bête au compte et rien de demandé : c'est son guide qui s'ouvre.
  const only = !params.get('species') && !params.get('animal') && !requestedCategory && personalAnimals.length === 1 ? personalAnimals[0] : null;
  const animal = personalAnimals.find((entry) => entry.id === params.get('animal')) ?? only;
  const id = params.get('species') ?? (animal ? String(animal.speciesId) : null);

  useEffect(() => {
    if (!id || !/^\d+$/.test(id)) return;
    let cancelled = false;
    Promise.all([
      api.getSpecies(id, locale) as Promise<SpeciesData>,
      api.getRecommendedEquipment(Number(id)).catch(() => null) as Promise<EquipmentData | null>,
    ]).then(([species, equipment]) => {
      if (!cancelled) { setSheet({ id, species, equipment }); setFailure(null); }
    }).catch(() => { if (!cancelled) setFailure(id); });
    return () => { cancelled = true; };
  }, [id, attempt, locale]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api.getMyAnimals(token).then((items) => {
      if (!cancelled) { setAnimals({ token, items }); setAnimalError(false); }
    }).catch(() => { if (!cancelled) setAnimalError(true); });
    return () => { cancelled = true; };
  }, [token, attempt]);

  useEffect(() => {
    if (query === null) return;
    let cancelled = false;
    api.searchSpecies(query, 12, 0).then((data) => {
      if (!cancelled) {
        setResults((data.results ?? []).map(normalizeSpeciesResult).filter((s): s is SpeciesSummary => s !== null));
        setSearchError(false); setSearching(false);
      }
    }).catch(() => { if (!cancelled) { setSearchError(true); setSearching(false); } });
    return () => { cancelled = true; };
  }, [query, attempt]);

  const current = sheet?.id === id ? sheet : null;
  const invalidId = id !== null && !/^\d+$/.test(id);
  const failed = invalidId || (id !== null && failure === id);
  const latin = current ? current.species.profile?.scientificName || current.species.canonicalName || current.species.scientificName : undefined;
  const workshop = getHabitatSpecies(habitatSpeciesId(latin));
  const taxonomy = current ? guideCategoryForSpecies(current.species) : null;
  const classified = workshop ? workshopCategory(workshop, taxonomy) : taxonomy;
  const choices = current && !classified ? guideChoicesForSpecies(current.species) : [];
  const explicitCategory = isGuideCategory(requestedCategory) ? requestedCategory : null;
  // Avec une espèce, la catégorie demandée ne vaut que si elle fait partie des milieux possibles pour elle.
  const category: GuideCategory | null = current ? (classified ?? (explicitCategory && choices.includes(explicitCategory) ? explicitCategory : null)) : id && !failed ? null : explicitCategory;
  const chosen = GUIDE_CATEGORIES.find((entry) => entry.id === category);
  const opened = Boolean(current || chosen);
  const loading = Boolean(id && !current && !failed);

  // Le guide choisi vient sous les yeux et reçoit le focus ; une page ouverte par un lien ne bouge pas.
  const asked = `${id ?? ''}:${category ?? ''}`;
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (!opened) {
      if (!loading) previous.current = '';
      return;
    }
    const before = previous.current;
    previous.current = asked;
    if (before === null || before === asked || only) return;
    // Même espèce, milieu choisi à l'instant : c'est le guide de ce milieu qu'on attend.
    const target = id && before.startsWith(`${id}:`) ? groupGuide.current : result.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }, [asked, id, loading, only, opened]);
  // Un animal sauvage n'a ni guide d'installation, ni matériel à acheter.
  const wild = isWildSpecies(latin);

  function search(event: FormEvent) {
    event.preventDefault();
    if (text.trim().length < 2) return;
    setSearching(true); setResults(null); setSearchError(false);
    if (query === text.trim()) setAttempt((value) => value + 1);
    else setQuery(text.trim());
  }

  const categoryLinks = (ids: readonly GuideCategory[], withSpecies = false) => (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {ids.map((entry) => (
        <Link
          key={entry}
          href={`/guides?category=${entry}${withSpecies ? `&species=${id}` : ''}`}
          aria-current={category === entry ? 'page' : undefined}
          data-place={placeOf(GUIDE_KIND[entry])}
          className="grid min-h-28 content-between gap-3 rounded-card bg-tint p-4 text-body leading-snug font-semibold text-ink no-underline hover:underline aria-[current]:outline-2 aria-[current]:outline-accent"
        >
          <AnimalSilhouette kind={GUIDE_KIND[entry]} size={44} className="text-ink-2" />
          {t(`guides.categories.${entry}.title`)}
        </Link>
      ))}
    </div>
  );

  const picker = (
    <div className="grid gap-6">
      <section aria-labelledby="guide-species-picker" className="grid gap-4">
        <h2 id="guide-species-picker" className="m-0 text-h3">{t('guides.chooseSpecies')}</h2>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          {token ? (
            <Field label={t('guides.myAnimals')} hint={animalError ? t('guides.animalsError') : undefined}>
              <select
                value={animal?.id ?? ''}
                onChange={(event) => {
                  const next = personalAnimals.find((entry) => entry.id === event.target.value);
                  router.replace(next ? `${guidePath(next.speciesId)}&animal=${encodeURIComponent(next.id)}` : guidePath());
                }}
              >
                <option value="">{t('guides.chooseAnimal')}</option>
                {personalAnimals.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            </Field>
          ) : null}
          <form onSubmit={search} role="search" className="grid gap-2">
            <Field label={t('guides.searchSpecies')} hint={t('guides.searchHint')}>
              <input type="search" value={text} onChange={(event) => setText(event.target.value)} minLength={2} maxLength={120} />
            </Field>
            <Button type="submit" variant="secondary" className="justify-self-start" loading={searching} disabled={text.trim().length < 2}>{t('guides.search')}</Button>
          </form>
        </div>
        {token && animalError ? <Button variant="quiet" className="justify-self-start" onClick={() => setAttempt((value) => value + 1)}>{t('common.retry')}</Button> : null}
        <div aria-live="polite">
          {searchError ? <Alert severity="warning" title={t('guides.loadError')} /> : null}
          {results?.length === 0 ? <p className="m-0 text-ink-2">{t('guides.noResults')}</p> : null}
          {results && results.length > 0 ? (
            <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
              {results.map((species) => ({ species, display: speciesDisplayName(locale, species.commonNameFr, species.latin, species.names) })).map(({ species, display }) => (
                <li key={species.id}>
                  <Link href={guidePath(species.id)} className={buttonClasses({ variant: 'secondary', wrap: true, className: 'w-full justify-start gap-x-3 text-left' })}>
                    <SpeciesName display={display} />
                    {display.isLatin ? null : <i lang="la" className="latin font-normal text-ink-2">{species.latin}</i>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>
      <section aria-labelledby="guide-categories" className="grid gap-4">
        <h2 id="guide-categories" className="m-0 text-h3">{t('guides.categoriesTitle')}</h2>
        {categoryLinks(GUIDE_CATEGORIES.map((entry) => entry.id))}
      </section>
    </div>
  );

  const habitat = current?.species.habitat;
  const documentedHabitat = !workshop && sourced(habitat) ? habitat! : null;
  const equipment = current && !workshop && category !== 'dogs' && category !== 'cats' ? ownEquipment(current.equipment) : null;
  const pet = workshop ? undefined : petEquipment(latin);
  const atHome = category === 'dogs' || category === 'cats';
  const lines = category ? [0, 1, 2, 3, 4].map((at) => ({ code: `e${at}`, label: t(`guides.categories.${category}.equipment.e${at}`) })) : [];

  return (
    <div className="cv-container grid gap-8 py-6 sm:py-8">
      <SectionHeader title={t('guides.title')} description={opened ? undefined : t('guides.intro')} />

      {opened || loading ? (
        <details key={asked} className="guide-change noprint">
          <summary>
            <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
            {t('guides.change')}
          </summary>
          {picker}
        </details>
      ) : (
        picker
      )}

      {failed ? (
        <Alert severity="warning" title={t('guides.loadError')}>
          <Button variant="quiet" onClick={() => { setFailure(null); setAttempt((value) => value + 1); }}>{t('common.retry')}</Button>
        </Alert>
      ) : null}
      {loading ? <LoadingPage /> : null}
      {!opened && !loading && !failed ? <p className="m-0 text-ink-2">{t('guides.start')}</p> : null}

      {opened ? (
        <div ref={result} tabIndex={-1} className="guide-result">
          {current ? (
            <section aria-labelledby="guide-selected-species" className="grid gap-6">
              <SectionHeader
                level={2}
                id="guide-selected-species"
                title={<SpeciesName display={speciesDisplayName(locale, current.species.profile?.commonNameFr, latin ?? '', current.species.names)} />}
                latin={latin}
                description={wild ? undefined : workshop ? t('guides.workshop.intro') : documentedHabitat ? t('guides.speciesIntro') : undefined}
                actions={
                  <div className="flex flex-wrap gap-2">
                    {workshop ? (
                      <Link href={animal ? `/habitat?animal=${encodeURIComponent(animal.id)}` : `/habitat?espece=${workshop.id}`} className={buttonClasses()}>
                        {t('common.designHabitat')}
                      </Link>
                    ) : null}
                    <Link href={speciesPath(current.id)} className={buttonClasses({ variant: 'secondary' })}>{t('guides.fullSpecies')}</Link>
                  </div>
                }
              />
              {wild ? (
                <>
                  <WildNotice />
                  {hasWildFeeding(current.species.feeding) ? <WildFeedingSection feeding={current.species.feeding} /> : null}
                  {hasWildHabitat(current.species.habitat, null) ? <WildHabitatSection habitat={current.species.habitat ?? null} distribution={null} /> : null}
                  {hasWildBehavior(current.species.behavior) ? <WildBehaviorSection behavior={current.species.behavior} /> : null}
                </>
              ) : (
                <>
                  {choices.length > 0 ? (
                    <Alert severity="info" title={t(choices.length === 2 ? 'guides.chooseWater' : choices.length === 3 ? 'guides.chooseHabitat' : 'guides.unknownCategory')}>
                      <div className="mt-3">{categoryLinks(choices, true)}</div>
                    </Alert>
                  ) : null}
                  {workshop ? <WorkshopGuide species={workshop} /> : null}
                  {!workshop && !atHome ? (
                    documentedHabitat ? <HabitatSection habitat={documentedHabitat} distribution={null} /> : <Alert severity="info" title={t('guides.noHabitat')} />
                  ) : null}
                  {!workshop && !atHome && !documentedHabitat?.minSpaceSize && !documentedHabitat?.spaceRequirements ? <p className="m-0 text-ink-2">{t('guides.noDimensions')}</p> : null}
                  {equipment || pet ? <EquipmentSection equipment={equipment} latin={latin} category={current.species.profile?.category} /> : !current.equipment && !workshop && !atHome ? <p className="m-0 text-ink-2">{t('guides.noEquipment')}</p> : null}
                  {sourced(current.species.behavior) ? <BehaviorSection behavior={current.species.behavior!} /> : null}
                  {sourced(current.species.feeding) ? <FeedingSection feeding={current.species.feeding!} food={foodOf({ scientificName: latin, category: current.species.profile?.category, dietType: current.species.feeding!.dietType })} /> : null}
                </>
              )}
            </section>
          ) : null}

          {chosen && category && !wild ? (
            <>
              <section ref={groupGuide} tabIndex={-1} aria-labelledby="guide-category-title" className="guide-group">
                <header data-place={placeOf(GUIDE_KIND[category])} className="cv-bleed grid overflow-hidden rounded-card bg-tint lg:grid-cols-2">
                  <div className="grid content-center px-4 pt-3 pb-6 sm:px-6 lg:px-8 lg:py-10">
                    <SectionHeader
                      level={2}
                      id="guide-category-title"
                      title={t(`guides.categories.${category}.title`)}
                      description={atHome ? undefined : t(current ? 'guides.speciesScope' : 'guides.categoryScope')}
                    />
                  </div>
                  {chosen.photo ? (
                    <Figure {...photoSources(chosen.photo)} ratio="16/9" alt="" className="order-first lg:order-none [&_.cv-photo]:rounded-none [&_figcaption]:px-4 lg:[&_figcaption]:pb-2 sm:[&_figcaption]:px-6" />
                  ) : null}
                </header>
                <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
                  <div className="grid content-start gap-4">
                    <h3 className="m-0 text-h3">{t('guides.installation')}</h3>
                    <ol role="list" className="guide-steps">
                      {['space', 'setup', 'care'].map((step) => <li key={step}>{t(`guides.categories.${category}.${step}`)}</li>)}
                    </ol>
                  </div>
                  <div className="grid content-start gap-8">
                    {workshop ? null : (
                      <section aria-labelledby="guide-checklist" className="grid gap-3">
                        <h3 id="guide-checklist" className="m-0 text-h3">{t('guides.checklist')}</h3>
                        <GuideChecklist storageKey={`${category}${id ? `-${id}` : ''}`} lines={lines} />
                        <p className="m-0 text-ui"><ShopsLink aisle={GUIDE_AISLE[category]}>{t('store.buy.where')}</ShopsLink></p>
                      </section>
                    )}
                  </div>
                </div>
              </section>
              {atHome ? <LivingZones category={category} /> : null}
              {!atHome && !workshop ? (
                <HabitatPlan
                  key={`${category}:${id ?? ''}`}
                  storageKey={`${category}${id ? `-${id}` : ''}`}
                  suggestedDimensions={parseHabitatDimensions(documentedHabitat?.minSpaceSize)}
                  equipment={lines.map((line) => line.label)}
                />
              ) : null}
              {category === 'freshwater' || category === 'marine' ? (
                <Card as="section" title={t('guides.diagramsTitle')} titleId="guide-aquarium-diagrams">
                  <div className="grid gap-6 sm:grid-cols-2">
                    <Figure {...photoSources('guideAquariumFilter')} fit="contain" ratio="16/9" alt={t('guides.filterDiagram')} caption={t('guides.filterDiagram')} />
                    <Figure {...photoSources('guideNitrogenCycle')} fit="contain" ratio="16/9" alt={t('guides.cycleDiagram')} caption={t('guides.cycleDiagram')} />
                  </div>
                </Card>
              ) : null}
              <DangersLink group={current ? dangerGroupOf(current.species) : DANGER_GROUP[category]} className="justify-self-start" />
              <section aria-labelledby="guide-sources" className="grid gap-3">
                <h3 id="guide-sources" className="m-0 text-h4">{t('guides.sources')}</h3>
                <ul className="m-0 grid list-none gap-2 p-0 text-ui">
                  {GUIDE_SOURCES[category].map((source) => (
                    <li key={source.url}>
                      <ExternalLink href={source.url} lang="en" className="text-accent-text underline underline-offset-2">{source.title}</ExternalLink>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Groupe de la page « Dangers » pour un guide ouvert sans espèce ; les autres mammifères n'en ont pas un seul. */
const DANGER_GROUP: Partial<Record<GuideCategory, 'dog' | 'cat' | 'rodent' | 'rabbit' | 'bird' | 'reptile' | 'amphibian' | 'fish' | 'invertebrate'>> = {
  dogs: 'dog', cats: 'cat', rodents: 'rodent', rabbits: 'rabbit', birds: 'bird', reptiles: 'reptile', amphibians: 'amphibian',
  freshwater: 'fish', marine: 'fish', insects: 'invertebrate', arachnids: 'invertebrate',
};

const GUIDE_AISLE: Record<GuideCategory, Aisle> = {
  dogs: 'mammals', cats: 'mammals', rodents: 'mammals', rabbits: 'mammals', mammals: 'mammals', birds: 'birds', reptiles: 'terrarium',
  amphibians: 'terrarium', freshwater: 'aquarium', marine: 'aquarium', insects: 'terrarium', arachnids: 'terrarium',
};

const GUIDE_KIND: Record<GuideCategory, SilhouetteKind> = {
  dogs: 'dog', cats: 'cat', rodents: 'rodent', rabbits: 'rabbit', mammals: 'horse', birds: 'bird', reptiles: 'reptile',
  amphibians: 'amphibian', freshwater: 'fish', marine: 'fish', insects: 'invertebrate', arachnids: 'spider',
};

export default function GuidesPage() {
  return <Suspense fallback={<LoadingPage />}><GuideView /></Suspense>;
}
