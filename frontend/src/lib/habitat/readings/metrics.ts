/**
 * Lecture d'un relevé d'habitat : quelles mesures proposer à un animal, à quelle plage publiée les
 * comparer. Les plages et leurs pages viennent de `docs/HABITAT-SOURCES.json`
 * (`scripts/build-habitat-data.mjs`) ; sans plage publiée, il n'y a pas d'appréciation.
 */
import { silhouetteKindOf } from '@/components/ui/AnimalSilhouette';
import data from '@/content/habitat/readings.json';
import { habitatSpeciesId } from '@/lib/habitat/studio/match';
import type { ReadingField } from './api';

export interface SourcedRange {
  min: number | null;
  max: number | null;
  /** Pages qui écrivent ces chiffres (une par borne si aucune ne donne les deux). */
  sources: string[];
}

/** `tolerated` : limites que la source dit supportées, autour de la plage qu'elle recommande. */
type SpeciesRange = SourcedRange & { tolerated?: SourcedRange; /** Écrite pour tout le groupe (« les mantes »), pas pour cette espèce. */ broad?: boolean };

interface SpeciesNeeds {
  group: string;
  layout: string;
  water?: Partial<Record<'temperature' | 'ph' | 'gh' | 'salinity' | 'ammonia' | 'nitrite' | 'nitrate', SpeciesRange | null>>;
  air?: Partial<Record<'basking' | 'cool' | 'warm' | 'night' | 'humidity' | 'humidityNight', SpeciesRange | null>>;
}

const SPECIES = data.species as unknown as Record<string, SpeciesNeeds>;
export const READING_RULES = data.rules as Record<keyof typeof data.rules, SourcedRange>;

export const HABITAT_KINDS = ['freshwater', 'marine', 'terrarium', 'aquaterrarium'] as const;
export type HabitatKind = (typeof HABITAT_KINDS)[number];
export const isHabitatKind = (value: unknown): value is HabitatKind => HABITAT_KINDS.includes(value as HabitatKind);

export interface MetricSpec {
  /** Unité affichée ; vide pour un pH ou une densité. */
  unit: string;
  /** Décimales affichées au plus. */
  decimals: number;
  /** Bornes acceptées par l'API. */
  min: number;
  max: number;
}

export const METRICS: Record<ReadingField, MetricSpec> = {
  temperatureC: { unit: '°C', decimals: 1, min: -20, max: 80 },
  hotspotC: { unit: '°C', decimals: 1, min: -20, max: 100 },
  humidity: { unit: '%', decimals: 1, min: 0, max: 100 },
  ph: { unit: '', decimals: 2, min: 0, max: 14 },
  salinity: { unit: '', decimals: 4, min: 0.9, max: 1.1 },
  ammonia: { unit: 'mg/L', decimals: 3, min: 0, max: 100 },
  nitrite: { unit: 'mg/L', decimals: 3, min: 0, max: 100 },
  nitrate: { unit: 'mg/L', decimals: 1, min: 0, max: 1000 },
  gh: { unit: '°dGH', decimals: 1, min: 0, max: 100 },
  kh: { unit: '°dKH', decimals: 1, min: 0, max: 100 },
  waterChangePercent: { unit: '%', decimals: 0, min: 1, max: 100 },
};

/** Mesures d'abord proposées, puis celles rangées sous « Autres mesures ». */
const FIELDS: Record<HabitatKind, { main: ReadingField[]; more: ReadingField[] }> = {
  freshwater: { main: ['temperatureC', 'ph', 'ammonia', 'nitrite', 'nitrate', 'gh'], more: ['kh'] },
  marine: { main: ['temperatureC', 'salinity', 'ph', 'ammonia', 'nitrite', 'nitrate'], more: ['kh'] },
  terrarium: { main: ['temperatureC', 'hotspotC', 'humidity'], more: [] },
  aquaterrarium: { main: ['temperatureC', 'hotspotC', 'ph', 'ammonia', 'nitrite', 'nitrate'], more: ['gh', 'kh', 'humidity'] },
};

export const holdsWater = (kind: HabitatKind) => kind !== 'terrarium';

export interface HabitatProfile {
  /** Espèce connue de l'atelier d'habitat, avec ses plages. */
  speciesId?: string;
  /** Type d'habitat proposé d'office. */
  kind: HabitatKind;
  /** Type établi par les données de l'espèce : rien à choisir. */
  certain: boolean;
  fish: boolean;
  /** Point chaud attendu (reptiles, ou espèce dont une source en décrit un). */
  hotspot: boolean;
  /** La plage publiée vaut pour tout le terrarium, pas pour son côté frais. */
  ambient?: boolean;
}

const KIND_OF_LAYOUT: Record<string, HabitatKind> = { freshwater: 'freshwater', marine: 'marine', paludarium: 'aquaterrarium' };

/** Crevettes, écrevisses et grenouilles aquatiques du catalogue : leur classe n'y dit pas qu'elles vivent dans l'eau. */
const AQUATIC_GENERA = /^(caridina|neocaridina|cherax|procambarus|hymenochirus|xenopus)\b/i;

/**
 * Habitat d'un animal d'après son espèce, sinon d'après sa classe. `null` : mammifère ou oiseau, les
 * relevés ne le concernent pas. L'eau douce n'est qu'une proposition : la classe ne dit pas la salinité.
 */
export function habitatProfile(scientificName?: string | null, animalClass?: string | null): HabitatProfile | null {
  const id = habitatSpeciesId(scientificName);
  const known = id ? SPECIES[id] : undefined;
  const group = silhouetteKindOf(animalClass);
  if (id && known) {
    const kind = KIND_OF_LAYOUT[known.layout] ?? 'terrarium';
    return { speciesId: id, kind, certain: true, fish: known.group === 'fish', hotspot: Boolean(known.air?.basking), ambient: Boolean(known.air && !known.air.cool) };
  }
  // Un animal de l'atelier sans plage de relevé est un mammifère (hamster).
  if (id || group === 'mammal' || group === 'bird') return null;
  const aquatic = group === 'fish' || /^(elasmobranchii|malacostraca|gastropoda|bivalvia|crust)/i.test(animalClass ?? '') || AQUATIC_GENERA.test(scientificName ?? '');
  return { kind: aquatic ? 'freshwater' : 'terrarium', certain: false, fish: group === 'fish', hotspot: group === 'reptile' };
}

export function fieldsFor(kind: HabitatKind, profile: Pick<HabitatProfile, 'hotspot'>): { main: ReadingField[]; more: ReadingField[] } {
  const { main, more } = FIELDS[kind];
  if (profile.hotspot) return { main, more };
  return { main: main.filter((f) => f !== 'hotspotC'), more: [...more, ...main.filter((f) => f === 'hotspotC')] };
}

export interface MetricRange extends SpeciesRange {
  /** Repère général d'aquarium, et non plage propre à l'espèce. */
  general: boolean;
  /** La nuit : plage publiée, ou plancher seul (`max` nul) quand la source dit « peut descendre à ». */
  night?: SourcedRange;
  /** Sans objet la nuit : la lampe du point chaud est éteinte. */
  dayOnly?: boolean;
  humid?: boolean;
  /** Repère qui s'ajoute aux nitrates de l'eau du robinet. */
  aboveTap?: boolean;
}

/** Plage publiée d'une mesure pour cet animal, ou `null` : aucune appréciation. */
export function rangeFor(field: ReadingField, kind: HabitatKind, profile: HabitatProfile): MetricRange | null {
  const needs = profile.speciesId ? SPECIES[profile.speciesId] : undefined;
  const own = (range: SpeciesRange | null | undefined, extra: Partial<MetricRange> = {}): MetricRange | null =>
    range ? { ...range, general: false, ...extra } : null;
  const rule = (range: SourcedRange, extra: Partial<MetricRange> = {}): MetricRange | null => (holdsWater(kind) ? { ...range, general: true, ...extra } : null);

  switch (field) {
    case 'temperatureC':
      return needs?.water ? own(needs.water.temperature) : own(needs?.air?.cool ?? needs?.air?.warm, { night: needs?.air?.night ?? undefined });
    case 'hotspotC':
      return own(needs?.air?.basking, { dayOnly: true });
    case 'humidity':
      return own(needs?.air?.humidity, { night: needs?.air?.humidityNight ?? undefined, humid: true });
    case 'ph':
    case 'gh':
    case 'salinity':
      return own(needs?.water?.[field]);
    case 'ammonia':
    case 'nitrite':
      return own(needs?.water?.[field]) ?? rule(READING_RULES[field]);
    case 'nitrate':
      if (needs?.water?.nitrate) return own(needs.water.nitrate, { aboveTap: true });
      // En eau de mer, le repère publié ne vaut que pour un bac de poissons : coraux et crevettes demandent moins.
      if (kind === 'marine') return profile.fish ? rule(READING_RULES.nitrateMarine) : null;
      return rule(READING_RULES.nitrateFreshwater, { aboveTap: true });
    default:
      return null;
  }
}

/** `tolerated` : hors de la plage recommandée, dans les limites que la même source dit supportées. */
export type ReadingStatus = 'within' | 'tolerated' | 'above' | 'below';
export const isOutside = (status: ReadingStatus | null | undefined): boolean => status === 'above' || status === 'below';

/** Nuit au sens des plages de nuit : relevé pris entre 20 h et 8 h, heure de l'appareil. */
export const isNight = (at: Date) => at.getHours() >= 20 || at.getHours() < 8;

/** Au lever, l'habitat se réchauffe encore : une valeur de nuit n'y est pas un écart. */
const isDawn = (at: Date) => at.getHours() >= 8 && at.getHours() < 10;

type Bounds = Pick<SourcedRange, 'min' | 'max'>;

/** Bornes qui valent à cette heure : ce sont elles que l'écran écrit à côté de l'appréciation. */
export function boundsAt(range: MetricRange, at: Date): Bounds | null {
  if (!isNight(at)) return range;
  return range.dayOnly ? null : nightBounds(range);
}

function nightBounds(range: MetricRange): Bounds {
  if (range.night?.min == null) return range;
  if (range.night.max !== null) return range.night;
  return { min: range.min === null ? null : Math.min(range.night.min, range.min), max: range.max };
}

export function assess(value: number, range: MetricRange | null, at: Date): ReadingStatus | null {
  const bounds = range && boundsAt(range, at);
  if (!range || !bounds) return null;
  const inside = ({ min, max }: Bounds) => (min === null || value >= min) && (max === null || value <= max);
  if (inside(bounds)) {
    // Une seule borne écrite (point chaud « 29 °C au plus », humidité « 60 % au moins ») : rien ne dit où s'arrête l'autre côté.
    return (range.dayOnly && bounds.min === null) || (range.humid && bounds.max === null) ? null : 'within';
  }
  if (range.tolerated && inside(range.tolerated)) return 'tolerated';
  // Le soir et au lever, l'habitat passe d'une plage à l'autre : entre les deux, on ne se prononce pas.
  if (isDawn(at) && range.dayOnly && bounds.min !== null && value < bounds.min) return null;
  const other = isDawn(at) ? nightBounds(range) : isNight(at) && range.night?.max != null ? range : null;
  if (other) {
    const lows = [bounds.min, other.min].filter((v) => v !== null);
    const highs = [bounds.max, other.max].filter((v) => v !== null);
    const between = { min: lows.length === 2 ? Math.min(...lows) : null, max: highs.length === 2 ? Math.max(...highs) : null };
    if (inside(between)) return null;
  }
  return bounds.min !== null && value < bounds.min ? 'below' : 'above';
}

export const UNREADABLE = 'unreadable';
export const OUT_OF_BOUNDS = 'outOfBounds';
/** Salinité en g/L (« 35 ») tapée à la place d'une densité (« 1,025 »). */
export const GRAMS_PER_LITRE = 'gramsPerLitre';
export type ParsedReading = { value: number | null } | { error: typeof UNREADABLE | typeof OUT_OF_BOUNDS | typeof GRAMS_PER_LITRE };

/** Saisie au clavier : « 7,2 », « -3 », vide (non mesuré) ; une densité « 1025 » se lit 1,025. */
export function parseReading(field: ReadingField, raw: string): ParsedReading {
  const text = raw.trim().replace(/\s/g, '').replace(',', '.').replace('−', '-');
  if (text === '') return { value: null };
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return { error: UNREADABLE };
  let value = Number(text);
  if (field === 'salinity' && /^\d{4}$/.test(text)) value /= 1000;
  if (field === 'salinity' && value >= 5 && value <= 50) return { error: GRAMS_PER_LITRE };
  const { min, max, decimals } = METRICS[field];
  if (value < min || value > max || (field === 'waterChangePercent' && !Number.isInteger(value))) return { error: OUT_OF_BOUNDS };
  // La valeur gardée est celle qui s'affiche : « 26 °C » ne peut pas être « au-dessus de 24–26 ».
  return { value: Number(value.toFixed(decimals)) };
}

const NBSP = '\u00a0';

/** Nombre seul, dans la langue de l'écran ; une densité garde ses trois décimales (« 1,020 »). */
export function formatNumber(locale: string, field: ReadingField, value: number): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: field === 'salinity' ? 3 : 0,
    maximumFractionDigits: METRICS[field].decimals,
  }).format(value);
}

export function formatReading(locale: string, field: ReadingField, value: number): string {
  const { unit } = METRICS[field];
  return `${formatNumber(locale, field, value)}${unit ? `${NBSP}${unit}` : ''}`;
}

/** « 24–26 °C », « ≥ 50 % », « ≤ 20 mg/L », « 0 mg/L » quand rien ne doit être détecté. */
export function formatRangeText(locale: string, field: ReadingField, { min, max }: Pick<SourcedRange, 'min' | 'max'>): string {
  if (min !== null && max !== null) return `${formatNumber(locale, field, min)}–${formatReading(locale, field, max)}`;
  if (max !== null) return max === 0 ? formatReading(locale, field, 0) : `≤${NBSP}${formatReading(locale, field, max)}`;
  return min === null ? '' : `≥${NBSP}${formatReading(locale, field, min)}`;
}
