/**
 * L'habitat du jeu, décrit par ce qui s'y voit et s'y mesure. `rightState` part des données publiées
 * (content/habitat/species.json) ; `withFault` n'y change qu'une chose, prouvée par game.json.
 * Fonctions pures : aucun texte, aucune valeur qui ne découle pas des données.
 */
import data from '@/content/habitat/game.json';
import { buildScene, footprint, groundHeight, restingSpot } from '../studio/layout';
import { dimensionsFor, grossLitres, holdsWater, isAquatic, type Sizing } from '../studio/sizing';
import { HABITAT_RULES, getHabitatSpecies } from '../studio/species';
import type { Dimensions, HabitatSpecies, SceneItem, Vec3 } from '../studio/types';
import { FAULT_TOPIC, TOPICS, type Advice, type HabitatState, type Proof, type RightChoice, type Topic } from './types';

export const GAME_PROOFS = data.proofs as unknown as Record<string, Proof[]>;
export const GAME_ADVICE = data.advice as unknown as Record<string, Advice[] | undefined>;
export const RIGHT_CHOICES = data.right as unknown as Record<string, RightChoice | undefined>;
/** Espèces du jeu : celles qui ont au moins deux sujets d'erreur prouvés, dans l'ordre des données. */
export const GAME_SPECIES_IDS: readonly string[] = Object.keys(GAME_PROOFS).filter((id) => new Set(GAME_PROOFS[id].map((p) => FAULT_TOPIC[p.fault])).size > 1);

export const speciesOf = (id: string): HabitatSpecies => {
  const species = getHabitatSpecies(id);
  if (!species) throw new Error(`Espèce absente de l'atelier : ${id}`);
  return species;
};

/** Ce qui sert de refuge dans la scène, du plus parlant au plus général. */
const SHELTERS = ['hide_warm', 'hide_cool', 'hide_humid', 'caves', 'cork_bark', 'live_rock', 'vertical_cover', 'live_plants', 'driftwood'];
/** Retirés avec les refuges : sans eux, l'habitat est vraiment nu. */
const BARE = [...SHELTERS, 'floating_plants', 'leaf_litter', 'moss', 'smooth_rocks'];
/** Diamètre dessiné quand la roue convient ; la citation (docs/HABITAT-JEU.json) en donne le minimum. */
const RIGHT_WHEEL_CM = 31;
/** Le minimum publié, 12 pouces. */
export const MIN_WHEEL_CM = 30.5;
const DRAWN_WHEEL_CM = 30;
const SMALL_WHEEL_CM = 18;
/** Au-delà, la scène ne dessine plus tous les animaux posés : le nombre annoncé se compte à l'image. */
const MOST_DRAWN = 6;

const needs = (species: HabitatSpecies, code: string) => species.furnishings.some((f) => f.code === code && f.required);
const lists = (species: HabitatSpecies, code: string) => species.furnishings.some((f) => f.code === code);
const middle = (min: number, max: number) => Math.round((min + max) / 2);

function rightCompany(species: HabitatSpecies): number {
  const { mode, groupMin } = species.social ?? { mode: 'solitary', groupMin: null };
  if (mode === 'solitary' || species.cohabitation?.mode === 'alone') return 1;
  if (mode === 'pair') return 2;
  const reference = species.recommended ?? species.minimum;
  return groupMin === null ? Math.min(MOST_DRAWN, reference?.forCount ?? 1) : Math.max(groupMin, species.minimum?.forCount ?? 1);
}

/** Taille minimale publiée pour ce nombre d'animaux. */
export function minimumFor(species: HabitatSpecies, company: number): HabitatSpecies['minimum'] {
  const { minimum, recommended, extraPerAnimal: extra } = species;
  if (!minimum || company <= minimum.forCount) return minimum;
  if (minimum.litres && extra?.litres) return { ...minimum, litres: minimum.litres + extra.litres * (company - minimum.forCount), forCount: company };
  return recommended && recommended.forCount !== null && recommended.forCount >= company ? { ...recommended, forCount: company } : minimum;
}

/** Sols qui conviennent seuls : les feuilles mortes se posent sur un autre sol. */
export const wholeGrounds = ({ id, substrate }: HabitatSpecies) => substrate.types.filter((type) => type !== 'leaf_litter' && !RIGHT_CHOICES[id]?.partGrounds?.includes(type));

/** Plage d'humidité à atteindre le jour, celle qu'affiche l'hygromètre de la scène. */
export function humidityRange({ id, air }: HabitatSpecies): [number | null, number | null] {
  return RIGHT_CHOICES[id]?.dayHumidity ?? [air?.humidityMin ?? null, air?.humidityMax ?? null];
}

/** Taille conseillée, agrandie si la source demande plus de place pour ce nombre d'animaux. */
function rightDimensions(species: HabitatSpecies, company: number): Dimensions {
  const d = dimensionsFor(species.recommended ?? species.minimum);
  const wanted = minimumFor(species, company)?.litres;
  if (wanted && grossLitres(d) < wanted) d.width = Math.ceil((wanted * 1000) / (d.depth * d.height) / 5) * 5;
  const { width, height } = RIGHT_CHOICES[species.id] ?? {};
  return { ...d, width: width ?? d.width, height: height ?? d.height };
}

/** Nettement sous le minimum publié, jamais « à un centimètre près ». */
function crampedDimensions(species: HabitatSpecies): Dimensions {
  const d = dimensionsFor(species.minimum);
  const [w, z, h] = isAquatic(species) ? [0.62, 0.8, 0.68] : species.layout === 'arboreal' ? [0.75, 0.75, 0.6] : [0.6, 0.8, 1];
  const round = (value: number) => (value < 25 ? Math.round(value) : Math.round(value / 5) * 5);
  return { width: round(d.width * w), depth: round(d.depth * z), height: round(d.height * h) };
}

/** pH neutre quand la plage l'entoure, sinon son milieu : un relevé franchement dans la plage. */
const rightPh = (min: number, max: number) => (min < 7 && max > 7 ? 7 : Math.round((min + max) * 5) / 10);
/** Vers le bas de la plage : c'est là que les sources situent l'air de la journée, entre deux brumisations. */
const rightHumidity = (min: number, max: number | null) => Math.round(min + Math.min(10, ((max ?? min + 30) - min) * 0.4));

export function rightState(speciesId: string, variant: number): HabitatState {
  const species = speciesOf(speciesId);
  const { water, air, substrate } = species;
  const choice = RIGHT_CHOICES[speciesId] ?? {};
  const company = choice.company ?? rightCompany(species);
  const spot = air !== null && air.baskingMin !== null;
  return {
    speciesId,
    variant,
    dimensions: rightDimensions(species, company),
    ground: { type: substrate.types[0], depthCm: substrate.depthMinCm },
    company,
    males: false,
    missing: [],
    lid: lists(species, 'secure_lid') || lists(species, 'ventilation') ? 'closed' : null,
    waterTemp: water && holdsWater(species) && water.tempMin !== null && water.tempMax !== null ? middle(water.tempMin, water.tempMax) : null,
    heater: water?.heater === 'required' ? true : null,
    basking: spot ? (choice.basking ?? middle(air.baskingMin!, air.baskingMax ?? air.baskingMin!)) : null,
    cool: spot && air.coolMin !== null && air.coolMax !== null ? (choice.cool ?? middle(air.coolMin, air.coolMax)) : null,
    air: air && !spot && air.warmMin !== null && air.warmMax !== null ? middle(air.warmMin, air.warmMax) : null,
    humidity: air && air.humidityMin !== null ? (choice.humidity ?? (choice.dayHumidity ? middle(...choice.dayHumidity) : rightHumidity(air.humidityMin, air.humidityMax))) : null,
    uvb: air?.uvb === 'required' || air?.uvb === 'recommended' ? true : null,
    flow: water?.flow === 'low' || water?.flow === 'still' ? 'gentle' : null,
    ph: water && water.phMin !== null && water.phMax !== null ? rightPh(water.phMin, water.phMax) : null,
    salinity: water?.salinityMin && water.salinityMax ? Math.round((water.salinityMin + water.salinityMax) * 500) / 1000 : null,
    wheelCm: needs(species, 'wheel') ? RIGHT_WHEEL_CM : null,
  };
}

/** Écart entre un mauvais relevé et la plage : l'erreur se voit, elle ne se joue pas à un degré. */
const OFF = { water: 5, heat: 7, scorching: 10, air: 7, ph: 1, salinity: 0.007, humidity: 25 };

/** `pick` : tirage entre 0 et 1, quand une même erreur a plusieurs formes. */
export function withFault(state: HabitatState, proof: Proof, pick = 0): HabitatState {
  const species = speciesOf(state.speciesId);
  const { water, air, social } = species;
  const without = (...codes: string[]): HabitatState => ({ ...state, missing: [...state.missing, ...codes] });
  switch (proof.fault) {
    case 'size_small':
      return { ...state, dimensions: crampedDimensions(species) };
    case 'ground_avoid': {
      const types = proof.types ?? [];
      return { ...state, ground: { ...state.ground, type: types[Math.min(types.length - 1, Math.floor(pick * types.length))] } };
    }
    case 'ground_shallow':
      return { ...state, ground: { ...state.ground, depthCm: Math.max(2, Math.round((state.ground.depthCm ?? 10) * 0.2)) } };
    case 'shelter_none':
      return without(...BARE);
    case 'shelter_one_end':
      return without(pick < 0.5 ? 'hide_cool' : 'hide_warm');
    case 'shelter_no_humid':
      return without('hide_humid');
    case 'branches_missing':
      return without('climbing_branches');
    case 'wheel_small':
      return { ...state, wheelCm: SMALL_WHEEL_CM };
    case 'nest_missing':
      return without('nest_box');
    case 'platform_missing':
      return without('basking_platform');
    case 'dish_missing':
      return without('water_dish');
    case 'heat_low':
      // Aucun point chaud : la lampe ne chauffe guère plus que le côté frais.
      return { ...state, basking: Math.max(air!.baskingMin! - OFF.heat, Math.min(state.cool ?? 0, air!.baskingMin! - 4)) };
    case 'heat_high':
      return { ...state, basking: air!.baskingMax! + OFF.scorching };
    case 'cool_high':
      return { ...state, cool: Math.min(air!.coolMax! + OFF.heat, state.basking!) };
    case 'air_low':
      return { ...state, air: air!.warmMin! - OFF.air };
    case 'air_high':
      return { ...state, air: air!.warmMax! + OFF.air };
    case 'water_cold':
      return { ...state, waterTemp: water!.tempMin! - OFF.water, heater: state.heater === null ? null : false };
    case 'water_hot':
      return { ...state, waterTemp: water!.tempMax! + OFF.water };
    case 'ph_low':
      return { ...state, ph: water!.phMin! - OFF.ph };
    case 'salinity_high':
      return { ...state, salinity: Math.round((water!.salinityMax! + OFF.salinity) * 1000) / 1000 };
    case 'humidity_low':
      return { ...state, humidity: Math.max(20, air!.humidityMin! - OFF.humidity) };
    case 'humidity_high':
      return { ...state, humidity: Math.min(95, air!.humidityMax! + OFF.humidity) };
    case 'uvb_missing':
      return { ...state, uvb: false };
    case 'flow_strong':
      return { ...state, flow: 'strong' };
    case 'lid_missing':
      return { ...state, lid: 'open' };
    case 'lid_airtight':
      return { ...state, lid: 'airtight' };
    case 'company_few':
      return { ...state, company: Math.max(1, Math.floor((social?.groupMin ?? 2) / 3)) };
    case 'company_many':
      return { ...state, company: social?.mode === 'pair' ? 5 : 2, males: proof.males ?? false };
  }
}

/* ── Scène ───────────────────────────────────────────────────────────────────────────────────── */

export interface GameScene {
  /** L'espèce, avec le sol de cet habitat à la place du sol conseillé. */
  species: HabitatSpecies;
  dimensions: Dimensions;
  items: SceneItem[];
  sizing: Sizing;
  /** Emplacement de ce qui manque, pour pouvoir le désigner. */
  absent: SceneItem[];
}

export function sceneOf(state: HabitatState): GameScene {
  const base = speciesOf(state.speciesId);
  const species: HabitatSpecies = { ...base, substrate: { ...base.substrate, types: [state.ground.type], depthMinCm: state.ground.depthCm } };
  const { items: all, sizing } = buildScene(species, state.dimensions, HABITAT_RULES, state.variant);
  const h = state.dimensions.height / 100;
  // Une pièce trop froide se lit aussi chez un mammifère, dont l'atelier ne dessine pas le thermomètre.
  if (state.air !== null && !all.some((item) => item.code === 'thermometer')) {
    all.push({ id: 'thermometer-1', code: 'thermometer', kind: 'probe', position: [(-0.92 * state.dimensions.width) / 200, h * 0.7, -state.dimensions.depth / 200 + 0.015], size: [0.045, 0.045, 0.014], rotation: 0, locked: true, custom: false });
  }
  const gone = (item: SceneItem) => state.missing.includes(item.code) || (item.code === 'heater' && state.heater === false) || (item.code === 'uvb' && state.uvb === false);
  const scale = (state.wheelCm ?? DRAWN_WHEEL_CM) / DRAWN_WHEEL_CM;
  const items = all.filter((item) => !gone(item)).map((item) => (item.kind === 'wheel' && scale !== 1 ? { ...item, size: item.size.map((n) => n * scale) as Vec3 } : item));
  return { species, dimensions: state.dimensions, items, sizing, absent: all.filter(gone) };
}

/** Refuges présents dans la scène, sans répétition. */
export const sheltersIn = (scene: GameScene): string[] => SHELTERS.filter((code) => scene.items.some((item) => item.code === code));

/* ── Sujets ──────────────────────────────────────────────────────────────────────────────────── */

/** Sujets que cet habitat permet de juger : une donnée publiée d'un côté, quelque chose à voir ou à lire de l'autre. */
export function topicsOf(state: HabitatState): Topic[] {
  const species = speciesOf(state.speciesId);
  const drawn = (code: string) => sceneOf({ ...state, missing: [] }).items.some((item) => item.code === code);
  const known: Record<Topic, boolean> = {
    size: species.minimum !== null,
    ground: true,
    shelter: SHELTERS.some((code) => lists(species, code)),
    branches: needs(species, 'climbing_branches'),
    wheel: state.wheelCm !== null,
    nest: needs(species, 'nest_box'),
    platform: needs(species, 'basking_platform') && drawn('basking_platform'),
    heat: state.basking !== null,
    air: state.air !== null,
    water: state.waterTemp !== null,
    ph: state.ph !== null,
    salinity: state.salinity !== null,
    humidity: state.humidity !== null && drawn('hygrometer'),
    uvb: state.uvb !== null,
    flow: state.flow !== null,
    dish: needs(species, 'water_dish'),
    lid: state.lid !== null,
    company: state.company !== null,
  };
  const unjudged = RIGHT_CHOICES[state.speciesId]?.unjudged ?? [];
  return TOPICS.filter((topic) => known[topic] && !unjudged.includes(topic));
}

/** Sujets qui se jugent à l'œil : leur description n'est donnée qu'à qui la demande ou ne voit pas l'image. */
export function isObserved({ speciesId }: HabitatState, topic: Topic): boolean {
  // Deux cachettes plutôt que trois, une vitre plutôt qu'une grille : l'image ne suffit pas à en juger.
  if (topic === 'shelter') return !GAME_PROOFS[speciesId].some(({ fault }) => fault === 'shelter_one_end' || fault === 'shelter_no_humid');
  return topic === 'branches' || topic === 'nest' || topic === 'platform' || topic === 'dish' || topic === 'uvb' || topic === 'flow';
}

const ITEM_OF: Partial<Record<Topic, string[]>> = {
  shelter: SHELTERS,
  branches: ['climbing_branches'],
  wheel: ['wheel'],
  nest: ['nest_box'],
  platform: ['basking_platform'],
  heat: ['heat_lamp'],
  air: ['thermometer'],
  water: ['heater', 'thermometer'],
  humidity: ['hygrometer', 'misting'],
  uvb: ['uvb'],
  flow: ['filter', 'circulation_pump'],
  dish: ['water_dish', 'large_water_area'],
};

/** Sujet d'un élément touché dans la scène ; `null` s'il ne fait pas partie de la liste. */
export function topicOfItem(item: SceneItem, rows: readonly Topic[]): Topic | null {
  return rows.find((topic) => ITEM_OF[topic]?.includes(item.code)) ?? null;
}

/** Où poser le numéro d'un sujet : sur l'élément, à sa place s'il manque, sinon là où il se constate. */
export function anchorOf(scene: GameScene, topic: Topic): Vec3 {
  const { species, dimensions: d, sizing, items, absent } = scene;
  const w = d.width / 100;
  const h = d.height / 100;
  const z = d.depth / 100;
  const level = (sizing.waterLevelCm ?? d.height) / 100;
  const codes = topic === 'water' ? ['thermometer'] : (ITEM_OF[topic] ?? []);
  for (const code of codes) {
    const item = items.find((entry) => entry.code === code) ?? absent.find((entry) => entry.code === code);
    if (!item) continue;
    // Le haut d'un grand élément, sans sortir de la cuve ni tomber derrière un voisin.
    const [, depth] = footprint(item);
    return [item.position[0], item.position[1] + item.size[1] * 0.72, item.position[2] + depth * 0.3];
  }
  const floor = groundHeight(sizing, species, d, z * 0.4);
  if (topic === 'size') return [-w * 0.3, 0, z / 2 + 0.03 + Math.max(w, z) * 0.025];
  if (topic === 'ground') return [-w * 0.18, floor, z * 0.42];
  if (topic === 'lid') return [w * 0.26, h, z * 0.3];
  if (topic === 'ph') return [w * 0.36, level * 0.86, z / 2];
  if (topic === 'salinity') return [-w * 0.36, level * 0.86, z / 2];
  if (topic === 'company') {
    if (isAquatic(species)) return [w * 0.04, level * 0.52, z * 0.2];
    // Au-dessus de l'animal : posé dessus, le repère le cacherait.
    const [x, y, depth] = restingSpot(species, d, sizing, items)!.position;
    return [x, Math.min(h, y + 0.05 + h * 0.2), depth];
  }
  return [0, h * 0.5, 0];
}
