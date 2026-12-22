/**
 * Calculs de l'atelier d'habitat : ce qu'une taille donnée implique (volume, poids, puissance,
 * débit, sol, population). Fonctions pures. Chaque coefficient vient d'une règle sourcée
 * (`content/habitat/rules.json`) : sans règle, la valeur n'est pas calculée, donc pas affichée.
 */
import {
  DIMENSION_MAX,
  DIMENSION_MIN,
  type Dimensions,
  type Fit,
  type HabitatSpecies,
  type Quantity,
  type SizeReference,
  type SizingRule,
} from './types';

export type RuleSet = Record<string, SizingRule>;

export interface Sizing {
  grossLitres: number;
  floorCm2: number;
  /** Eau réellement versée : marge d'air, sol et décor déduits. */
  netLitres: number | null;
  /** Hauteur d'eau et de sol dessinées dans la scène, en centimètres. */
  waterLevelCm: number | null;
  substrateCm: number;
  substrateLitres: number;
  substrateKg: Quantity | null;
  /** Poids en service publié : eau, verre, sol, décor et meuble compris. */
  totalWeightKg: Quantity | null;
  heaterWatts: Quantity | null;
  filterLitresPerHour: Quantity | null;
  /** Brassage d'un bac marin, assuré par des pompes dédiées : à ne pas confondre avec la filtration. */
  circulationLitresPerHour: Quantity | null;
  waterChangeLitres: Quantity | null;
  uvbLengthCm: Quantity | null;
  lightHours: Quantity | null;
  drainageLitres: number | null;
  cyclingWeeks: Quantity | null;
  /** Nombre d'animaux que la source permet de placer (jamais extrapolé sans règle publiée). */
  population: Quantity | null;
}

/** Marge d'air dessinée quand aucune règle sourcée ne la fixe : un repère de dessin, pas un conseil. */
const DRAWN_WATER_GAP_CM = 4;
const DRAWN_SUBSTRATE_CM = 4;

/**
 * Chaleur à prévoir hors de l'eau : `lamp` quand l'espèce a un point chaud (ou un reptile un côté chaud),
 * `room` quand il suffit de tenir la pièce, ou un appoint, dans une plage ; `null` sinon.
 */
export function heatSource({ air, group }: HabitatSpecies): 'lamp' | 'room' | null {
  if (!air || group === 'mammal' || group === 'fish') return null;
  if (air.baskingMin !== null || air.baskingMax !== null) return 'lamp';
  if (air.warmMin === null) return null;
  return group === 'reptile' ? 'lamp' : 'room';
}

export const isAquatic = (species: Pick<HabitatSpecies, 'layout'>) =>
  species.layout === 'freshwater' || species.layout === 'marine';
/** Vrai si l'habitat contient un vrai volume d'eau à chauffer et à filtrer. */
export const holdsWater = (species: Pick<HabitatSpecies, 'layout' | 'water'>) =>
  isAquatic(species) || (species.layout === 'paludarium' && species.water !== null);

export const grossLitres = ({ width, depth, height }: Dimensions) => (width * depth * height) / 1000;

export function validDimensions(d: Dimensions): boolean {
  return [d.width, d.depth, d.height].every((n) => Number.isFinite(n) && n >= DIMENSION_MIN && n <= DIMENSION_MAX);
}

export function clampDimension(value: number): number {
  if (!Number.isFinite(value)) return DIMENSION_MIN;
  return Math.min(DIMENSION_MAX, Math.max(DIMENSION_MIN, Math.round(value)));
}

function range(rule: SizingRule | undefined, unit: Quantity['unit'], factor = 1): Quantity | null {
  if (!rule) return null;
  const min = rule.min ?? rule.max;
  const max = rule.max ?? rule.min;
  if (min === null || max === null) return null;
  return { min: min * factor, max: max * factor, unit };
}

/** Une cuve répond à une référence si ses trois côtés, ou à défaut son volume, l'atteignent. */
export function meetsReference(d: Dimensions, reference: SizeReference): boolean {
  const sides = [
    [d.width, reference.width],
    [d.depth, reference.depth],
    [d.height, reference.height],
  ] as const;
  if (sides.some(([value, wanted]) => wanted !== null && value + 0.5 < wanted)) return false;
  if (reference.litres !== null && grossLitres(d) + 0.5 < reference.litres) return false;
  return true;
}

const hasData = (reference: SizeReference | null): reference is SizeReference =>
  reference !== null && [reference.width, reference.depth, reference.height, reference.litres].some((v) => v !== null);

export function fitOf(species: HabitatSpecies, d: Dimensions): Fit {
  if (!hasData(species.minimum)) return 'unknown';
  if (!meetsReference(d, species.minimum)) return 'too_small';
  // Sans taille conseillée publiée, on dit seulement que le minimum est atteint.
  if (!hasData(species.recommended)) return 'met';
  return meetsReference(d, species.recommended) ? 'comfortable' : 'minimum';
}

/** Formats rectangulaires proposés quand la source ne publie qu'un volume. */
const COMMON_TANKS: Dimensions[] = [
  { width: 40, depth: 25, height: 30 },
  { width: 60, depth: 30, height: 36 },
  { width: 80, depth: 35, height: 45 },
  { width: 100, depth: 40, height: 50 },
  { width: 120, depth: 50, height: 50 },
  { width: 150, depth: 50, height: 60 },
  { width: 200, depth: 60, height: 60 },
];

/** Des dimensions concrètes qui satisfont la référence (côtés manquants complétés). */
export function dimensionsFor(reference: SizeReference | null): Dimensions {
  if (!hasData(reference)) return { width: 80, depth: 40, height: 45 };
  const base =
    COMMON_TANKS.find((tank) => meetsReference(tank, reference)) ?? COMMON_TANKS[COMMON_TANKS.length - 1];
  const d: Dimensions = {
    width: reference.width ?? base.width,
    depth: reference.depth ?? Math.min(base.depth, reference.width ?? base.depth),
    height: reference.height ?? base.height,
  };
  // Un volume publié avec des côtés trop petits (cuve plus haute, par exemple) : on allonge.
  if (reference.litres !== null && grossLitres(d) < reference.litres) {
    d.width = Math.ceil((reference.litres * 1000) / (d.depth * d.height) / 5) * 5;
  }
  return { width: clampDimension(d.width), depth: clampDimension(d.depth), height: clampDimension(d.height) };
}

export const startingDimensions = (species: HabitatSpecies) => dimensionsFor(species.recommended ?? species.minimum);

/** Les espèces dont la taille publiée tient dans cette cuve, les mieux logées d'abord. */
export function speciesFitting(all: HabitatSpecies[], d: Dimensions, layouts?: HabitatSpecies['layout'][]): HabitatSpecies[] {
  const rank: Record<Fit, number> = { comfortable: 0, met: 1, minimum: 2, unknown: 3, too_small: 4 };
  return all
    .filter((species) => !layouts || layouts.includes(species.layout))
    .map((species) => ({ species, fit: fitOf(species, d) }))
    .filter(({ fit }) => fit !== 'unknown' && fit !== 'too_small')
    .sort((a, b) => rank[a.fit] - rank[b.fit])
    .map(({ species }) => species);
}

const SAND_TYPES = new Set(['sand', 'topsoil_sand']);
const GRAVEL_TYPES = new Set(['fine_gravel']);

function substrateDepth(species: HabitatSpecies, d: Dimensions, rules: RuleSet): number {
  const published = species.substrate.depthMinCm;
  if (published !== null) return Math.min(published, d.height * 0.6);
  if (species.substrate.types[0] === 'bare') return 0;
  const rule = isAquatic(species) ? rules.substrate_depth_gravel_cm ?? rules.substrate_depth_planted_cm : undefined;
  return Math.min(rule?.min ?? DRAWN_SUBSTRATE_CM, d.height * 0.25);
}

function population(species: HabitatSpecies, d: Dimensions): Quantity | null {
  if (species.social?.mode === 'solitary' || species.cohabitation?.mode === 'alone') return { min: 1, max: 1, unit: 'animals' };
  const minimum = species.minimum;
  const start = Math.max(minimum?.forCount ?? 1, species.social?.groupMin ?? 1);
  if (!minimum || fitOf(species, d) === 'too_small') return null;
  const extra = species.extraPerAnimal;
  let max = start;
  if (extra?.litres && minimum.litres !== null) {
    max = minimum.forCount + Math.floor((grossLitres(d) - minimum.litres) / extra.litres);
  } else if (extra?.floorCm2 && minimum.width !== null && minimum.depth !== null) {
    max = minimum.forCount + Math.floor((d.width * d.depth - minimum.width * minimum.depth) / extra.floorCm2);
  }
  return { min: start, max: Math.max(start, max), unit: 'animals' };
}

export function computeSizing(species: HabitatSpecies, d: Dimensions, rules: RuleSet): Sizing {
  const floorCm2 = d.width * d.depth;
  const substrateCm = substrateDepth(species, d, rules);
  const substrateLitres = (floorCm2 * substrateCm) / 1000;
  const kind = species.substrate.types[0];
  const density = SAND_TYPES.has(kind) && isAquatic(species)
    ? range(rules.sand_density_kg_per_litre, 'kg', substrateLitres)
    : GRAVEL_TYPES.has(kind)
      ? range(rules.gravel_density_kg_per_litre, 'kg', substrateLitres)
      : null;

  let waterLevelCm: number | null = null;
  let netLitres: number | null = null;
  if (holdsWater(species)) {
    const gap = rules.water_line_gap_cm?.min ?? DRAWN_WATER_GAP_CM;
    // Terrarium aquatique : l'eau s'arrête sous la plateforme émergée, dessinée aux deux tiers.
    waterLevelCm = species.layout === 'paludarium' ? d.height * 0.6 : Math.max(d.height * 0.5, d.height - gap);
    const displaced = rules.decor_displacement_percent;
    const taken = displaced ? ((displaced.min ?? 0) + (displaced.max ?? displaced.min ?? 0)) / 200 : 0;
    netLitres = (floorCm2 * waterLevelCm * (1 - taken)) / 1000;
  }

  const lowFlow = species.water?.flow === 'low' || species.water?.flow === 'still';
  const turnover = species.layout === 'marine'
    ? rules.marine_filter_turnover_per_hour
    : lowFlow
      ? rules.filter_turnover_low_flow ?? rules.filter_turnover_per_hour
      : rules.filter_turnover_per_hour;
  const change = species.layout === 'marine'
    ? rules.water_change_percent_week_marine ?? rules.water_change_percent_week
    : rules.water_change_percent_week;
  const heated = species.water?.heater === 'required' || species.water?.heater === 'room_dependent';
  // La part de longueur à éclairer n'est publiée que pour les vivariums au sol, pas pour ceux en hauteur.
  const uvb = (species.air?.uvb === 'required' || species.air?.uvb === 'recommended') && (species.layout === 'terrestrial' || species.layout === 'burrowing');
  const drainage = species.furnishings.some((f) => f.code === 'drainage_layer') ? rules.drainage_layer_cm : undefined;

  return {
    grossLitres: grossLitres(d),
    floorCm2,
    netLitres,
    waterLevelCm,
    substrateCm,
    substrateLitres,
    substrateKg: density,
    totalWeightKg: isAquatic(species) ? range(rules.total_weight_kg_per_litre, 'kg', grossLitres(d)) : null,
    heaterWatts: netLitres !== null && heated ? range(rules.heater_w_per_litre, 'W', netLitres) : null,
    filterLitresPerHour: netLitres !== null ? range(turnover, 'L/h', netLitres) : null,
    circulationLitresPerHour: netLitres !== null && species.layout === 'marine' ? range(rules.marine_circulation_per_hour, 'L/h', netLitres) : null,
    waterChangeLitres: netLitres !== null ? range(change, 'L', netLitres / 100) : null,
    uvbLengthCm: uvb ? range(rules.uvb_coverage_fraction, 'cm', d.width) : null,
    lightHours: species.light && (species.light.hoursMin ?? species.light.hoursMax) !== null
      ? { min: species.light.hoursMin ?? species.light.hoursMax!, max: species.light.hoursMax ?? species.light.hoursMin!, unit: 'h' }
      : isAquatic(species)
        ? range(species.layout === 'marine' ? rules.lighting_hours_reef : rules.lighting_hours_aquarium, 'h')
        : null,
    drainageLitres: drainage ? (floorCm2 * (drainage.min ?? drainage.max ?? 0)) / 1000 || null : null,
    cyclingWeeks: holdsWater(species) ? range(rules.cycling_duration_weeks, 'weeks') : null,
    population: population(species, d),
  };
}

/** Puissances courantes de chauffage d'aquarium, pour traduire un calcul en produit que l'on trouve. */
const HEATER_SIZES = [25, 50, 75, 100, 150, 200, 300];

/** Choisit la puissance du commerce au milieu de la plage ; au-delà de 300 W, plusieurs chauffages. */
export function heaterChoice(watts: Quantity): { watts: number; count: number } {
  const target = (watts.min + watts.max) / 2;
  const count = Math.max(1, Math.ceil(target / HEATER_SIZES[HEATER_SIZES.length - 1]));
  const each = target / count;
  return { watts: HEATER_SIZES.find((size) => size >= each * 0.95) ?? 300, count };
}

/** Arrondi lisible : entier sous 20, puis au pas de 5, puis de 10. */
export function roundQuantity(value: number, unit: Quantity['unit']): number {
  if (['pH', 'sg', 'mg/l', 'dGH', '°C', 'h', 'weeks', 'months', 'animals', '%'].includes(unit)) return Math.round(value * 1000) / 1000;
  const v = Math.abs(value);
  if (v < 10) return Math.round(value * 10) / 10;
  if (v < 100) return Math.round(value);
  if (v < 500) return Math.round(value / 5) * 5;
  return Math.round(value / 10) * 10;
}
