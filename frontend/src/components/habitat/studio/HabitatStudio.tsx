'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Copy, ImageDown, Pause, Play, Printer, Pencil, Ruler, Share2, Shuffle, X } from 'lucide-react';
import { Alert, Button, ErrorBoundary, ExternalLink, SectionHeader, buttonClasses } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { isGuestUser } from '@/lib/guest';
import { Link } from '@/i18n/navigation';
import { api, type Animal } from '@/lib/api';
import { buildCarnetHtml } from '@/lib/carnet-share';
import { copyText } from '@/lib/clipboard';
import { isNative, useIsNative } from '@/lib/platform';
import { fileSlug, saveOrShareFile } from '@/lib/save-file';
import { webPageUrl } from '@/lib/site-url';
import { storedChecks, workshopChecksKey, writeChecks } from '@/lib/guide-checks';
import { placeOfHabitat } from '@/lib/place';
import { studioSpeciesId } from '@/lib/habitat/studio/match';
import { buildChecklist } from '@/lib/habitat/studio/checklist';
import { HABITAT_CSS, habitatBodyHtml } from '@/lib/habitat/studio/printable';
import { DECOR_CATALOG, buildScene, clampItem, createDecor, availableDecor, overlaps } from '@/lib/habitat/studio/layout';
import { readDraft, writeDraft } from '@/lib/habitat/studio/projects';
import { drawnAnimals, fitOf, heatSource, isOpenAir, speciesFitting, startingDimensions } from '@/lib/habitat/studio/sizing';
import { MAX_ITEMS, fromQuery, newSnapshot, toQuery, type HabitatSnapshot } from '@/lib/habitat/studio/snapshot';
import { STUDIO_SPECIES, STUDIO_SPECIES_IDS, getStudioSpecies } from '@/lib/habitat/studio/catalog';
import { HABITAT_RULES, habitatSpeciesName } from '@/lib/habitat/studio/species';
import { CHECKLIST_GROUPS, type Dimensions, type HabitatLayout, type SceneItem, type Vec3 } from '@/lib/habitat/studio/types';
import { SceneLoading, webglAvailable } from './SceneLoading';
import { BuyNote } from '@/components/shop/BuyLinks';
import { studioAisle } from '@/lib/shop/terms';
import { StudioChecklist } from './StudioChecklist';
import { useQuantityLabel } from './quantity-label';
import { DimensionsPanel, StudioControls } from './StudioControls';
import { StudioEditor } from './StudioEditor';
import { StudioPlan } from './StudioPlan';
import { StudioProjects } from './StudioProjects';
import type { SceneMarker, SceneTag, SceneView } from './StudioScene';
import { conditionRows } from './conditions';
import { formatDimensions, formatNeed, formatQuantity, sourceHost } from './format';
import { useMotionAllowed } from './useMotionAllowed';
import './studio.css';

const StudioScene = dynamic(() => import('./StudioScene'), { ssr: false, loading: SceneLoading });

/** Codes portés par un repère numéroté, du plus utile au moins utile (12 au plus). */
const MARKER_ORDER = [
  'heat_lamp', 'uvb', 'basking_platform', 'hide_warm', 'hide_humid', 'hide_cool', 'heater', 'filter', 'circulation_pump', 'skimmer', 'led', 'climbing_branches', 'cork_bark',
  'live_rock', 'driftwood', 'caves', 'smooth_rocks', 'live_plants', 'vertical_cover', 'floating_plants', 'moss', 'misting', 'feeding_ledge', 'wheel', 'nest_box', 'water_dish',
  'large_water_area', 'leaf_litter',
  'terrarium_heating', 'shelter', 'hides', 'perches', 'pool', 'hay', 'feeder', 'drinker', 'shelves', 'tunnels', 'climbing_structure', 'sand_bath', 'bird_bath', 'toys', 'chew_toys', 'shade',
  'thermometer', 'hygrometer',
];
/** Habitats qui se comparent : une cage ne remplace pas un aquarium. */
const COMPARABLE: HabitatLayout[][] = [['freshwater', 'marine', 'paludarium'], ['terrestrial', 'arboreal', 'burrowing'], ['cage'], ['aviary'], ['enclosure'], ['pond']];
const DEFAULT_SPECIES = 'betta';
const HISTORY_LIMIT = 40;

function initialSnapshot(): HabitatSnapshot {
  const species = getStudioSpecies(DEFAULT_SPECIES) ?? STUDIO_SPECIES[0];
  return newSnapshot(species.id, startingDimensions(species));
}

/** Ce qui a déjà été coché pour cette espèce, ici ou dans son guide. */
const withChecks = (snapshot: HabitatSnapshot): HabitatSnapshot => {
  const checked = storedChecks(workshopChecksKey(snapshot.speciesId));
  return checked ? { ...snapshot, checked: [...checked] } : snapshot;
};

/**
 * Atelier d'habitat : choisir une espèce et une taille, voir la cuve en 3D avec ses repères, et repartir
 * avec la liste de ce qu'il faut. Ouvert à tous, sans compte ; Premium ajoute la modification du décor
 * et l'enregistrement de plusieurs projets.
 */
export default function HabitatStudio() {
  const t = useTranslations('habitatStudio');
  const locale = useLocale();
  const params = useSearchParams();
  const { user, token } = useAuth();
  const premium = user?.isPremium === true;
  const canEdit = premium && Boolean(token);
  const motionAllowed = useMotionAllowed();
  const quantityLabel = useQuantityLabel();

  const [snapshot, setSnapshot] = useState<HabitatSnapshot>(initialSnapshot);
  const [ready, setReady] = useState(false);
  const [past, setPast] = useState<HabitatSnapshot[]>([]);
  const [future, setFuture] = useState<HabitatSnapshot[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [mode, setMode] = useState<'3d' | 'plan'>('3d');
  const [sceneFailed, setSceneFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [showMarkers, setShowMarkers] = useState(true);
  const [editing, setEditing] = useState(false);
  const editingScene = canEdit && editing;
  const dragStart = useRef<HabitatSnapshot | null>(null);
  const dragMoved = useRef(false);
  const [view, setView] = useState<{ name: SceneView; key: number }>({ name: 'three-quarter', key: 0 });
  const [sizeOpen, setSizeOpen] = useState(false);
  const sizeButton = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState('');
  const native = useIsNative();
  const printPlan = useRef<HTMLDivElement>(null);
  const [animals, setAnimals] = useState<{ id: string; name: string; speciesId: string }[]>([]);
  const capture = useRef<(() => Promise<Blob | null>) | null>(null);
  const keepCapture = useCallback((take: (() => Promise<Blob | null>) | null) => {
    capture.current = take;
  }, []);
  const stage = useRef<HTMLElement>(null);
  const wantedAnimal = params.get('animal');

  const species = getStudioSpecies(snapshot.speciesId) ?? STUDIO_SPECIES[0];
  const { dimensions } = snapshot;

  // Première ouverture : le lien partagé d'abord, sinon la dernière cuve ouverte sur cet appareil.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const shared = fromQuery(params, STUDIO_SPECIES_IDS);
      const draft = readDraft();
      if (shared) {
        const chosen = getStudioSpecies(shared.speciesId)!;
        const same = draft && draft.speciesId === shared.speciesId && !shared.dimensions ? draft : null;
        setSnapshot(withChecks(same ?? { ...newSnapshot(chosen.id, shared.dimensions ?? startingDimensions(chosen)), variant: shared.variant }));
      } else if (draft) setSnapshot(withChecks(draft));
      if (!webglAvailable()) {
        setSceneFailed(true);
        setMode('plan');
      }
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
    // Lu une seule fois : la suite appartient à la personne, pas à l'adresse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      writeDraft(snapshot);
      const key = workshopChecksKey(snapshot.speciesId);
      if (snapshot.checked.length > 0 || storedChecks(key)) writeChecks(key, snapshot.checked);
    }, 500);
    return () => clearTimeout(timer);
  }, [ready, snapshot]);

  // Animaux de la personne dont l'espèce a une fiche ici : la cuve se choisit alors en un geste.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      const mine: Animal[] = await api.getMyAnimals(token);
      const ids = [...new Set(mine.map((animal) => animal.speciesId))].slice(0, 12);
      const sheets = await Promise.all(
        ids.map(async (id) => {
          const sheet = (await api.getSpecies(String(id)).catch(() => null)) as { canonicalName?: string; scientificName?: string; profile?: { scientificName?: string } } | null;
          return [id, studioSpeciesId(sheet?.profile?.scientificName ?? sheet?.canonicalName ?? sheet?.scientificName)] as const;
        }),
      );
      if (cancelled) return;
      const bySpecies = new Map(sheets);
      const known = mine.flatMap((animal) => {
        const match = bySpecies.get(animal.speciesId);
        return match ? [{ id: animal.id, name: animal.name, speciesId: match }] : [];
      });
      setAnimals(known);
      const wanted = known.find((animal) => animal.id === wantedAnimal);
      if (wanted) {
        setSnapshot((previous) =>
          previous.speciesId === wanted.speciesId ? { ...previous, animalId: wanted.id } : withChecks(newSnapshot(wanted.speciesId, startingDimensions(getStudioSpecies(wanted.speciesId)!), wanted.id)),
        );
      } else if (wantedAnimal && mine.some((animal) => animal.id === wantedAnimal)) setNotice(t('animal.unknownSpecies'));
    })().catch(() => {
      // Sans la liste des animaux, l'atelier reste entier : on choisit l'espèce à la main.
    });
    return () => {
      cancelled = true;
    };
  }, [token, wantedAnimal, t]);

  /** Chaque changement voulu entre dans l'historique d'édition ; les curseurs, eux, n'y passent pas. */
  const commit = useCallback((next: HabitatSnapshot) => {
    setPast((history) => [...history.slice(-(HISTORY_LIMIT - 1)), snapshot]);
    setSnapshot(next);
    setFuture([]);
  }, [snapshot]);

  const chooseSpecies = useCallback(
    (id: string, options: { keepSize?: boolean; animalId?: string } = {}) => {
      const next = getStudioSpecies(id);
      if (!next) return;
      setSnapshot((previous) => ({ ...withChecks(newSnapshot(id, options.keepSize ? previous.dimensions : startingDimensions(next), options.animalId ?? '')), notes: previous.notes }));
      setPast([]);
      setFuture([]);
      setActive(null);
      setNotice('');
    },
    [],
  );

  const setDimensions = useCallback((next: Dimensions) => {
    setSnapshot((previous) => ({ ...previous, dimensions: next, items: previous.items?.map((item) => clampItem(item, next)) ?? null }));
  }, []);

  const base = useMemo(() => buildScene(species, dimensions, HABITAT_RULES, snapshot.variant), [species, dimensions, snapshot.variant]);
  const { sizing } = base;
  const items = useMemo(() => {
    if (!snapshot.items) return base.items;
    // Le matériel technique suit toujours la taille ; seul le décor garde la place choisie.
    return [...base.items.filter((item) => item.locked), ...snapshot.items.filter((item) => !item.locked)];
  }, [base.items, snapshot.items]);
  const checklist = useMemo(() => buildChecklist(species, sizing, HABITAT_RULES, items), [species, sizing, items]);
  const checked = useMemo(() => new Set(snapshot.checked), [snapshot.checked]);
  const done = checklist.filter((entry) => checked.has(entry.code)).length;

  const markers = useMemo<SceneMarker[]>(() => {
    const list: SceneMarker[] = [];
    for (const code of MARKER_ORDER) {
      const item = items.find((entry) => entry.code === code && !entry.custom);
      if (item && list.length < 12) list.push({ itemId: item.id, number: list.length + 1, label: t(`items.${code}.name`) });
    }
    return list;
  }, [items, t]);
  const numbers = useMemo(() => new Map(markers.map((marker) => [marker.itemId, marker.number])), [markers]);

  const tags = useMemo<SceneTag[]>(() => {
    const w = dimensions.width / 100;
    const h = dimensions.height / 100;
    const z = dimensions.depth / 100;
    const mirror = snapshot.variant % 2 === 0 ? 1 : -1;
    const { air, water } = species;
    const ambient = species.catalog?.ambient;
    const list: SceneTag[] = [];
    const hasBasking = air && (air.baskingMin !== null || air.baskingMax !== null);
    const warm = hasBasking ? formatNeed(locale, air.baskingMin, air.baskingMax, '°C') : formatNeed(locale, air?.warmMin, air?.warmMax, '°C');
    const add = (id: string, text: string | null, position: Vec3, tone: SceneTag['tone']) => {
      if (text) list.push({ id, text, position, tone });
    };
    if (sizing.waterLevelCm !== null) add('water', formatNeed(locale, water?.tempMin, water?.tempMax, '°C'), [0, (sizing.waterLevelCm / 100) * 0.62, z / 2], 'water');
    if (ambient) add('ambient', formatNeed(locale, ambient.min, ambient.max, '°C'), [-w * 0.31 * mirror, h * 0.74, z * 0.2], heatSource(species) === 'range' ? 'warm' : 'neutral');
    add('basking', warm, [-w * 0.31 * mirror, h * 0.74, z * 0.2], 'warm');
    add('cool', formatNeed(locale, air?.coolMin, air?.coolMax, '°C'), [w * 0.33 * mirror, h * 0.74, z * 0.2], 'cool');
    add('humidity', formatNeed(locale, air?.humidityMin, air?.humidityMax, '%'), [w * 0.02, h * 0.9, -z * 0.3], 'neutral');
    return list;
  }, [dimensions, locale, sizing.waterLevelCm, snapshot.variant, species]);

  const nf = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  // Au-delà de trois mètres, un côté se lit mieux en mètres.
  const side = (cm: number) => (cm > 300 ? `${nf.format(cm / 100)} m` : `${nf.format(cm)} cm`);
  const measures = { width: side(dimensions.width), depth: side(dimensions.depth), height: side(dimensions.height) };
  const open = isOpenAir(species);
  const name = habitatSpeciesName(species, locale);
  const fit = fitOf(species, dimensions);
  const selected = items.find((item) => item.id === active) ?? null;
  const selectedEntry = selected ? checklist.find((entry) => entry.code === selected.code) : undefined;
  const population = sizing.population;
  const animate = motionAllowed && !paused;
  const overlapping = useMemo(() => (snapshot.items ? overlaps(items) : []), [items, snapshot.items]);

  const figures = [
    ...(open ? [] : [{ key: 'gross', value: formatQuantity(locale, { min: sizing.grossLitres, max: sizing.grossLitres, unit: 'L' }) }]),
    ...(sizing.netLitres !== null ? [{ key: 'net', value: formatQuantity(locale, { min: sizing.netLitres, max: sizing.netLitres, unit: 'L' }) }] : []),
    ...(sizing.totalWeightKg ? [{ key: 'weight', value: formatQuantity(locale, sizing.totalWeightKg) }] : []),
    ...(sizing.waterLevelCm === null ? [{ key: 'floor', value: `${nf.format(sizing.floorCm2 / 10000)} m²` }] : []),
    ...(sizing.substrateLitres > 0 && (!species.catalog || species.substrate.depthMinCm !== null) ? [{ key: 'substrate', value: `${formatQuantity(locale, { min: sizing.substrateCm, max: sizing.substrateCm, unit: 'cm' })} · ${formatQuantity(locale, { min: sizing.substrateLitres, max: sizing.substrateLitres, unit: 'L' })}` }] : []),
    ...(sizing.heaterWatts && species.water?.heater === 'required' ? [{ key: 'heater', value: formatQuantity(locale, sizing.heaterWatts) }] : []),
    ...(sizing.filterLitresPerHour ? [{ key: 'filter', value: formatQuantity(locale, sizing.filterLitresPerHour) }] : []),
    ...(sizing.circulationLitresPerHour ? [{ key: 'circulation', value: formatQuantity(locale, sizing.circulationLitresPerHour) }] : []),
    ...(sizing.waterChangeLitres ? [{ key: 'waterChange', value: `${formatQuantity(locale, sizing.waterChangeLitres)} ${t('units.perWeek')}` }] : []),
    ...(sizing.uvbLengthCm ? [{ key: 'uvb', value: formatQuantity(locale, sizing.uvbLengthCm) }] : []),
  ];
  const conditions = conditionRows(locale, species, sizing.lightHours, t('units.hoursPerDay'));
  const suited = useMemo(
    () => speciesFitting(STUDIO_SPECIES, dimensions, COMPARABLE.find((layouts) => layouts.includes(species.layout)))
        // En plein air, un canari ne se compare pas à un hamster.
        .filter((s) => s.id !== species.id && (!isOpenAir(species) || s.group === species.group)).slice(0, 24),
    [dimensions, species],
  );

  const select = (id: string | null) => {
    setActive(id);
    setNotice('');
  };
  const toggleMarkers = () => {
    if (showMarkers && !editingScene) select(null);
    setShowMarkers(!showMarkers);
  };
  const toggleEditor = () => {
    select(null);
    if (!editing) {
      // Un décor se manipule directement, sans infobulle ni cible HTML au-dessus.
      setShowMarkers(false);
      if (!sceneFailed) setMode('3d');
    }
    setEditing(!editing);
  };
  const toggleSize = () => {
    setSizeOpen(!sizeOpen);
    // Ouvert, le panneau tient à l'écran avec la cuve : la page remonte la scène sous la barre du haut.
    if (!sizeOpen) requestAnimationFrame(() => stage.current?.scrollIntoView?.({ behavior: motionAllowed ? 'smooth' : 'auto', block: 'start' }));
  };
  const showInScene = (id: string) => {
    // Le lien explicite de la liste reste utilisable quand les repères sont visibles.
    if (!showMarkers || editingScene) return;
    if (!sceneFailed) setMode('3d');
    setActive(id);
    stage.current?.scrollIntoView?.({ behavior: motionAllowed ? 'smooth' : 'auto', block: 'start' });
  };
  const editItem = (next: SceneItem) => {
    if (!canEdit || next.locked) return;
    commit({ ...snapshot, items: items.map((item) => (item.id === next.id ? clampItem(next, dimensions) : item)) });
  };
  const drag = (started: boolean) => {
    if (started) {
      dragStart.current = snapshot;
      dragMoved.current = false;
    } else {
      const previous = dragStart.current;
      if (previous && dragMoved.current) {
        setPast((history) => [...history.slice(-(HISTORY_LIMIT - 1)), previous]);
        setFuture([]);
      }
      dragStart.current = null;
    }
  };
  const moveItem = (id: string, position: Vec3) => {
    if (!canEdit || !dragStart.current) return;
    dragMoved.current = true;
    setSnapshot((previous) => {
      const currentItems = previous.items ?? base.items;
      return { ...previous, items: currentItems.map((item) => item.id === id && !item.locked ? clampItem({ ...item, position }, dimensions) : item) };
    });
  };
  const addDecor = (index: number) => {
    if (!canEdit || !availableDecor(species).some((entry) => entry.index === index)) return;
    if (items.length >= MAX_ITEMS) {
      setNotice(t('editor.full'));
      return;
    }
    const item = createDecor(DECOR_CATALOG[index], items, species, dimensions, sizing);
    commit({ ...snapshot, items: [...items, item] });
    select(item.id);
  };

  // Dans l'app, l'origine de la WebView n'est pas une adresse à partager.
  const pageLink = () => {
    const path = `/habitat?${toQuery(snapshot)}`;
    return isNative() ? webPageUrl(locale, path) : `${window.location.origin}/${locale}${path}`;
  };
  const listText = () =>
    [
      t('share.heading', { species: name, size: formatDimensions(locale, dimensions) }),
      '',
      ...checklist.map((entry) => {
        const quantity = quantityLabel(entry);
        return `${checked.has(entry.code) ? '☑' : '☐'} ${t(`items.${entry.code}.name`)}${quantity ? ` (${quantity})` : ''}${entry.required ? '' : ` — ${t('checklist.optional')}`}`;
      }),
      '',
      pageLink(),
    ].join('\n');
  const copyList = async () => {
    try {
      await copyText(listText());
      setNotice(t('share.copied'));
    } catch {
      setNotice(t('share.copyFailed'));
    }
  };
  const heading = () => t('share.heading', { species: name, size: formatDimensions(locale, dimensions) });
  const fileBase = `habitat-${fileSlug(species.id, 'cuve')}-${dimensions.width}x${dimensions.depth}x${dimensions.height}`;
  const saveImage = async () => {
    try {
      const blob = await capture.current?.();
      if (!blob) throw new Error('no image');
      await saveOrShareFile(blob, `${fileBase}.png`, heading());
    } catch {
      setNotice(t('share.imageFailed'));
    }
  };
  /** App native, où l'impression est sans effet : le plan et la liste dans un fichier imprimable. */
  const shareSheet = async () => {
    const body = habitatBodyHtml({
      heading: heading(),
      planSvg: printPlan.current?.innerHTML ?? '',
      groups: CHECKLIST_GROUPS.map((group) => ({
        title: t(`groups.${group}`),
        lines: checklist
          .filter((entry) => entry.group === group)
          .map((entry) => ({
            name: t(`items.${entry.code}.name`),
            why: t(`items.${entry.code}.why`),
            quantity: quantityLabel(entry),
            checked: checked.has(entry.code),
            number: entry.sceneItemId ? numbers.get(entry.sceneItemId) : undefined,
            note: entry.required ? undefined : t('checklist.optional'),
          })),
      })).filter((group) => group.lines.length > 0),
      link: pageLink(),
    });
    const html = buildCarnetHtml({ lang: locale, title: heading(), css: HABITAT_CSS, bodyHtml: body });
    try {
      await saveOrShareFile(new Blob([html], { type: 'text/html' }), `${fileBase}.html`, heading());
    } catch (err) {
      console.error('Error sharing habitat sheet:', err);
      setNotice(t('share.sheetFailed'));
    }
  };

  const planTitle = t('plan.title', { species: name, size: formatDimensions(locale, dimensions) });
  const plan = <StudioPlan dimensions={dimensions} items={items} markers={showMarkers ? markers : []} measures={measures} activeItemId={editingScene || showMarkers ? active : null} title={planTitle} />;
  const printablePlan = <StudioPlan dimensions={dimensions} items={items} markers={markers} measures={measures} title={planTitle} />;
  const sceneOn = mode === '3d' && !sceneFailed;
  const toggle = buttonClasses({ size: 'sm', variant: 'secondary', className: 'aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent-text' });

  return (
    <div className="cv-container grid gap-10 py-6 sm:py-8">
      <SectionHeader title={t('title')} description={t('lead')} />

      <div className="habitat-studio-bench">
        <div className="habitat-studio-stage">
          <figure ref={stage} className="habitat-studio-frame m-0" data-sizing={sizeOpen || undefined} data-layout={species.layout} data-place={placeOfHabitat(species)}>
            <div className="habitat-studio-view">
              {sceneOn ? (
                <ErrorBoundary fallback={<div className="p-6">{plan}</div>}>
                  <StudioScene
                    species={species}
                    dimensions={dimensions}
                    sizing={sizing}
                    items={items}
                    markers={showMarkers ? markers : []}
                    tags={showMarkers ? tags : []}
                    measures={showMarkers ? measures : null}
                    activeItemId={editingScene || showMarkers ? active : null}
                    selectMeshes={showMarkers || editingScene}
                    onSelect={select}
                    onMove={editingScene ? moveItem : undefined}
                    onDrag={editingScene ? drag : undefined}
                    view={view}
                    animate={animate}
                    animals={drawnAnimals(species, sizing)}
                    onCapture={keepCapture}
                    onFailure={() => {
                      setSceneFailed(true);
                      setMode('plan');
                    }}
                  />
                </ErrorBoundary>
              ) : (
                <div className="habitat-studio-plan p-4 sm:p-8">{plan}</div>
              )}
              {selected && showMarkers && !editingScene ? (
                <div className="habitat-studio-card" aria-live="polite">
                  <div className="flex items-start justify-between gap-3">
                    <p className="m-0 font-display text-h4 text-ink">
                      {numbers.has(selected.id) ? <span className="mr-2 font-mono text-ui text-accent-text">{numbers.get(selected.id)}</span> : null}
                      {t(`items.${selected.code}.name`)}
                    </p>
                    <button type="button" className="-m-2 grid size-11 shrink-0 place-items-center text-ink-2 hover:text-ink" aria-label={t('scene.closeDetail')} onClick={() => select(null)}>
                      <X size={18} aria-hidden="true" />
                    </button>
                  </div>
                  {selectedEntry?.quantity ? <p className="m-0 font-mono text-ui text-ink">{quantityLabel(selectedEntry)}</p> : null}
                  <p className="m-0 text-ui text-ink-2">{t(`items.${selected.code}.why`)}</p>
                  {selectedEntry?.source ? (
                    <p className="m-0 text-meta">
                      <ExternalLink href={selectedEntry.source}>{t('source', { host: sourceHost(selectedEntry.source) })}</ExternalLink>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
            {/* Petits écrans : les réglages sont sous la scène, la taille se change donc ici, la cuve sous les yeux. */}
            <button ref={sizeButton} type="button" className="habitat-studio-size noprint" aria-expanded={sizeOpen} aria-controls="habitat-size" onClick={toggleSize}>
              <Ruler size={16} aria-hidden="true" />
              {t('dimensions.adjust')}
            </button>
            {sizeOpen ? (
              <DimensionsPanel
                id="habitat-size"
                className="noprint"
                species={species}
                dimensions={dimensions}
                onDimensions={setDimensions}
                onClose={() => {
                  setSizeOpen(false);
                  sizeButton.current?.focus();
                }}
              />
            ) : null}
          </figure>

          <div className="noprint flex flex-wrap items-center gap-2" role="group" aria-label={t('scene.toolbar')}>
            {canEdit ? (
              <Button size="sm" variant={editing ? 'secondary' : 'primary'} iconStart={<Pencil size={16} />} aria-expanded={editing} aria-controls="habitat-editor" onClick={toggleEditor}>
                {editing ? t('editor.stop') : t('editor.start')}
              </Button>
            ) : (
              <Link href="/parametres/abonnement" className={toggle}>{t('editor.start')} · Premium</Link>
            )}
            {!sceneFailed ? (
              <button type="button" className={toggle} aria-pressed={!sceneOn} onClick={() => setMode(sceneOn ? 'plan' : '3d')}>
                {t('scene.plan')}
              </button>
            ) : null}
            {sceneOn ? (
              <>
                {(['three-quarter', 'front', 'top'] as const).map((viewName) => (
                  <Button key={viewName} size="sm" variant="secondary" onClick={() => setView((previous) => ({ name: viewName, key: previous.key + 1 }))}>
                    {t(`scene.views.${viewName}`)}
                  </Button>
                ))}
                {motionAllowed && (sizing.waterLevelCm !== null || species.group === 'bird' || species.group === 'reptile') ? (
                  <Button size="sm" variant="secondary" iconStart={paused ? <Play size={16} /> : <Pause size={16} />} onClick={() => setPaused((value) => !value)}>
                    {species.group === 'bird' || species.group === 'reptile' ? (paused ? t('scene.playAnimals') : t('scene.pauseAnimals')) : (paused ? t('scene.play') : t('scene.pause'))}
                  </Button>
                ) : null}
              </>
            ) : null}
            <button type="button" className={toggle} aria-pressed={showMarkers} onClick={toggleMarkers}>
              {t('scene.markers')}
            </button>
            <Button
              size="sm"
              variant="secondary"
              iconStart={<Shuffle size={16} />}
              onClick={() => {
                commit({ ...snapshot, variant: (snapshot.variant + 1) % 24, items: null });
                setActive(null);
              }}
            >
              {t('scene.shuffle')}
            </Button>
          </div>
          <p className="noprint m-0 text-meta text-ink-2">{sceneFailed ? t('scene.unavailable') : t('scene.hint')}</p>
          {canEdit && editing ? (
            <StudioEditor
              species={species}
              dimensions={dimensions}
              items={items}
              onSelect={select}
              onClear={() => { commit({ ...snapshot, items: items.filter((item) => item.locked) }); select(null); }}
              selected={selected}
              overlapping={overlapping}
              canUndo={past.length > 0}
              canRedo={future.length > 0}
              modified={snapshot.items !== null}
              onUndo={() => {
                const previous = past[past.length - 1];
                if (!previous) return;
                setPast(past.slice(0, -1));
                setFuture([snapshot, ...future].slice(0, HISTORY_LIMIT));
                setSnapshot(previous);
              }}
              onRedo={() => {
                const [next, ...rest] = future;
                if (!next) return;
                setFuture(rest);
                setPast([...past, snapshot].slice(-HISTORY_LIMIT));
                setSnapshot(next);
              }}
              onReset={() => {
                commit({ ...snapshot, items: null });
                setActive(null);
              }}
              onChange={(item) => editItem(item)}
              onRemove={(id) => {
                if (!items.some((item) => item.id === id && !item.locked)) return;
                commit({ ...snapshot, items: items.filter((item) => item.id !== id) });
                setActive(null);
              }}
              onAdd={addDecor}
            />
          ) : null}
        </div>

        <aside aria-label={t('settings')} className="noprint rounded-card border border-line bg-surface p-4 sm:p-5">
          <StudioControls
            species={species}
            dimensions={dimensions}
            animals={animals}
            animalId={snapshot.animalId}
            onSpecies={(id) => chooseSpecies(id)}
            onAnimal={(id) => {
              const animal = animals.find((entry) => entry.id === id);
              if (animal) chooseSpecies(animal.speciesId, { animalId: animal.id });
              else setSnapshot((previous) => ({ ...previous, animalId: '' }));
            }}
            onDimensions={setDimensions}
          />
          {species.catalog ? (
            <Link href={`/species/${species.catalog.sheetId}`} className="mt-3 inline-flex min-h-11 items-center font-medium text-accent-text">
              {t('species.sheet')}
            </Link>
          ) : null}
        </aside>
      </div>

      {species.catalog?.euInvasive ? (
        <Alert severity="warning" title={t('invasive')}>
          <ExternalLink href={species.catalog.euInvasive}>{sourceHost(species.catalog.euInvasive)}</ExternalLink>
        </Alert>
      ) : null}

      {notice ? (
        <p role="status" className="noprint m-0 rounded-control bg-sunken px-4 py-3 text-ui text-ink">
          {notice}
        </p>
      ) : null}

      <section aria-labelledby="habitat-figures" className="grid gap-6">
        <SectionHeader
          level={2}
          id="habitat-figures"
          title={t('figures.title', { species: name, size: formatDimensions(locale, dimensions) })}
          description={population ? t('figures.population', { species: name, min: population.min, max: population.max, range: formatQuantity(locale, population, '').trim() }) : species.catalog ? t('figures.drawn') : undefined}
        />
        <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
          {figures.map(({ key, value }) => (
            <div key={key} className="border-t border-line pt-3">
              <dt className="text-ui text-ink-2">{t(`figures.${key}`)}</dt>
              <dd className="m-0 mt-1 font-mono text-h4 text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 max-w-[68ch] text-ui text-ink-2">{t(species.layout === 'enclosure' || species.layout === 'aviary' || species.layout === 'pond' ? 'figures.noteOpen' : 'figures.note')}</p>
      </section>

      <section aria-labelledby="habitat-list" className="grid gap-6">
        <SectionHeader
          level={2}
          id="habitat-list"
          title={t('checklist.title')}
          description={t('checklist.progress', { done, total: checklist.length })}
          actions={
            <span className="noprint flex flex-wrap gap-2">
              {native ? (
                <Button size="sm" variant="secondary" iconStart={<Share2 size={16} />} onClick={() => void shareSheet()}>
                  {t('share.sheet')}
                </Button>
              ) : (
                <Button size="sm" variant="secondary" iconStart={<Printer size={16} />} onClick={() => window.print()}>
                  {t('share.print')}
                </Button>
              )}
              <Button size="sm" variant="secondary" iconStart={<Copy size={16} />} onClick={() => void copyList()}>
                {t('share.copy')}
              </Button>
              {sceneOn ? (
                <Button size="sm" variant="secondary" iconStart={<ImageDown size={16} />} onClick={() => void saveImage()}>
                  {t('share.image')}
                </Button>
              ) : null}
            </span>
          }
        />
        <div ref={printPlan} className="hidden max-w-xl print:block">{printablePlan}</div>
        <BuyNote aisle={studioAisle(species)} />
        <StudioChecklist
          species={species}
          entries={checklist}
          checked={checked}
          numbers={numbers}
          onShow={showMarkers && !editingScene ? showInScene : undefined}
          onToggle={(code) => setSnapshot((previous) => ({ ...previous, checked: previous.checked.includes(code) ? previous.checked.filter((c) => c !== code) : [...previous.checked, code] }))}
        />
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="habitat-conditions" className="grid content-start gap-4">
          <h2 id="habitat-conditions" className="m-0 text-h3">
            {t('conditions.title')}
          </h2>
          <dl className="m-0">
            {conditions.map(([key, value]) => (
              <div key={key} className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-line py-2.5">
                <dt className="text-body text-ink-2">{t(`conditions.${key}`)}</dt>
                <dd className="m-0 font-mono text-body text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="m-0 text-meta text-ink-2">
            {t('conditions.sources')}{' '}
            {[...new Set(species.sources.map(sourceHost))].slice(0, 5).map((host, index) => (
              <span key={host}>
                {index > 0 ? ' · ' : ''}
                <ExternalLink href={species.sources.find((url) => sourceHost(url) === host)!}>{host}</ExternalLink>
              </span>
            ))}
          </p>
        </section>
        {species.warnings.length > 0 ? (
          <section aria-labelledby="habitat-warnings" className="grid content-start gap-4">
            <h2 id="habitat-warnings" className="m-0 text-h3">
              {t('warnings.title')}
            </h2>
            <ul className="m-0 grid list-none gap-3 p-0">
              {species.warnings.map((warning) => (
                <li key={warning.code}>
                  <Alert severity="warning" title={t(`warnings.${species.id}.${warning.code}`)}>
                    <ExternalLink href={warning.source}>{sourceHost(warning.source)}</ExternalLink>
                  </Alert>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <section aria-labelledby="habitat-suited" className="noprint grid gap-4">
        <h2 id="habitat-suited" className="m-0 text-h3">
          {t('suited.title')}
        </h2>
        <p className="m-0 max-w-[68ch] text-body text-ink-2">{suited.length > 0 ? t('suited.lead') : t('suited.none')}</p>
        {suited.length > 0 ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {suited.map((entry) => (
              <li key={entry.id}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    chooseSpecies(entry.id, { keepSize: true });
                    stage.current?.scrollIntoView({ behavior: motionAllowed ? 'smooth' : 'auto', block: 'start' });
                  }}
                >
                  {habitatSpeciesName(entry, locale)}
                  {fitOf(entry, dimensions) === 'minimum' ? <span className="text-meta text-ink-2">{t('suited.minimum')}</span> : null}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {fit !== 'too_small' && species.social && species.social.mode !== 'solitary' ? <p className="m-0 max-w-[68ch] text-ui text-ink-2">{t('suited.together')}</p> : null}
      </section>

      <section aria-label={t('premium.label')} className="noprint grid gap-6 border-t border-line pt-8">
          {!canEdit ? <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-2 text-body text-ink-2">
            <span className="max-w-[60ch]">{t('premium.text')}</span>
            <Link href="/parametres/abonnement" className="inline-flex min-h-11 items-center font-medium text-accent-text">
              {t('premium.link')}
            </Link>
          </p>
        : null}
        {token && !isGuestUser(user) ? (
          <StudioProjects
            token={token}
            readOnly={!premium}
            snapshot={snapshot}
            suggestedName={`${name} ${dimensions.width} × ${dimensions.depth}`}
            onOpen={(next) => {
              setSnapshot(next);
              setPast([]);
              setFuture([]);
              setActive(null);
            }}
          />
        ) : null}
      </section>
    </div>
  );
}
