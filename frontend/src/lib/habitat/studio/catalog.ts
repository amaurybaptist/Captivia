/**
 * Toutes les espèces de l'atelier : celles qui ont un guide détaillé (`species.ts`), puis celles du catalogue
 * (cages, volières, enclos, bassins, autres cuves). Chargé par la seule page `/habitat` : les fiches et les
 * animaux passent par `catalog-match.ts`, qui ne contient que les noms.
 */
import data from '@/content/habitat/catalog.json';
import { HABITAT_SPECIES } from './species';
import type { AnimalGroup, HabitatLayout, HabitatSpecies, SizeReference } from './types';

type Range = [number | null, number | null, number];
interface Compact {
  id: string;
  sheet: number;
  latin: string;
  names: Record<string, string>;
  group: AnimalGroup;
  layout: HabitatLayout;
  length: number;
  count?: number;
  /** Longueur, profondeur, hauteur (cm), litres, surface (cm²), effectif, par animal, page ; 0 : non publié. */
  min?: number[];
  best?: number[];
  scope?: 'housing';
  temperature?: Range;
  humidity?: Range;
  uvb?: [number, number];
  substrate?: string;
  depth?: [number, number];
  items?: [string, number, number][];
  invasive?: string;
}

const { urls, species } = data as unknown as { urls: string[]; species: Compact[] };

/** Au-dessus de cette température, une pièce habitée ne suffit pas à tenir un aquarium. */
const TROPICAL_WATER = 22;

function unfold(entry: Compact): HabitatSpecies {
  const { group, layout, min, temperature, humidity, uvb } = entry;
  const aquatic = layout === 'freshwater' || layout === 'marine' || layout === 'pond';
  const perAnimal = Boolean(min?.[6]);
  const size = (m: number[] | undefined): SizeReference | null =>
    m ? { width: m[0] || null, depth: m[1] || null, height: m[2] || null, litres: m[3] || null, floorCm2: m[4] || null, forCount: m[5], source: urls[m[7]] } : null;
  const [coldest, hottest] = temperature ?? [null, null];
  const heater = !aquatic || layout === 'pond' || coldest === null || group === 'amphibian' ? null : coldest >= TROPICAL_WATER ? 'required' : 'room_dependent';
  const cited = [min?.[7], temperature?.[2], humidity?.[2], uvb?.[1], entry.depth?.[1], ...(entry.items ?? []).map((item) => item[2])];
  return {
    id: entry.id,
    scientificName: entry.latin,
    synonyms: [],
    names: entry.names,
    group,
    layout,
    minimum: size(min),
    recommended: size(entry.best),
    extraPerAnimal: perAnimal ? { litres: null, floorCm2: min![4], source: urls[min![7]] } : null,
    social: null,
    water: aquatic || layout === 'paludarium'
      ? { tempMin: aquatic ? coldest : null, tempMax: aquatic ? hottest : null, phMin: null, phMax: null, hardnessMinDgh: null, hardnessMaxDgh: null, salinityMin: null, salinityMax: null, flow: null, heater }
      : null,
    air: aquatic && !uvb
      ? null
      : {
          baskingMin: null, baskingMax: null, warmMin: null, warmMax: null, coolMin: null, coolMax: null, nightMin: null, nightMax: null,
          humidityMin: aquatic ? null : (humidity?.[0] ?? null),
          humidityMax: aquatic ? null : (humidity?.[1] ?? null),
          uvb: uvb ? (uvb[0] ? 'required' : 'recommended') : null,
        },
    light: null,
    substrate: { types: entry.substrate ? [entry.substrate] : [], avoid: [], depthMinCm: entry.depth?.[0] ?? null, source: entry.depth ? urls[entry.depth[1]] : null },
    furnishings: (entry.items ?? []).map(([code, required, page]) => ({ code, required: required === 1, source: urls[page] })),
    cohabitation: null,
    warnings: [],
    adultLengthCm: { min: entry.length, max: entry.length },
    sources: [...new Set(cited.filter((page) => page !== undefined))].map((page) => urls[page]),
    catalog: {
      sheetId: entry.sheet,
      ambient: temperature && !aquatic ? { min: coldest, max: hottest, source: urls[temperature[2]] } : null,
      drawnCount: entry.count ?? 1,
      housing: entry.scope === 'housing',
      euInvasive: entry.invasive ?? null,
    },
  } as HabitatSpecies;
}

export const CATALOG_SPECIES: HabitatSpecies[] = species.map(unfold);
export const STUDIO_SPECIES: HabitatSpecies[] = [...HABITAT_SPECIES, ...CATALOG_SPECIES];
export const STUDIO_SPECIES_IDS: ReadonlySet<string> = new Set(STUDIO_SPECIES.map((s) => s.id));

const BY_ID = new Map(STUDIO_SPECIES.map((s) => [s.id, s]));
export const getStudioSpecies = (id: string | null | undefined) => BY_ID.get(id ?? '');
