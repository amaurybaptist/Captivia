/**
 * Jeu « Qu'est-ce qui cloche ? » : un habitat est décrit par ce qui s'y voit et s'y mesure
 * (`HabitatState`), jamais par du texte. Tout ce qui s'affiche passe par `habitatGame.*`.
 */
import type { Dimensions } from '../studio/types';

/** Ce que la personne peut désigner, dans l'ordre de la liste. */
export const TOPICS = [
  'size',
  'ground',
  'shelter',
  'branches',
  'wheel',
  'nest',
  'platform',
  'heat',
  'air',
  'water',
  'ph',
  'salinity',
  'humidity',
  'uvb',
  'flow',
  'dish',
  'lid',
  'company',
] as const;
export type Topic = (typeof TOPICS)[number];

export const FAULT_TOPIC = {
  size_small: 'size',
  ground_avoid: 'ground',
  ground_shallow: 'ground',
  shelter_none: 'shelter',
  shelter_one_end: 'shelter',
  shelter_no_humid: 'shelter',
  branches_missing: 'branches',
  wheel_small: 'wheel',
  nest_missing: 'nest',
  platform_missing: 'platform',
  heat_low: 'heat',
  heat_high: 'heat',
  cool_high: 'heat',
  air_low: 'air',
  air_high: 'air',
  water_cold: 'water',
  water_hot: 'water',
  ph_low: 'ph',
  salinity_high: 'salinity',
  humidity_low: 'humidity',
  humidity_high: 'humidity',
  uvb_missing: 'uvb',
  flow_strong: 'flow',
  dish_missing: 'dish',
  lid_missing: 'lid',
  lid_airtight: 'lid',
  company_few: 'company',
  company_many: 'company',
} as const satisfies Record<string, Topic>;
export type FaultCode = keyof typeof FAULT_TOPIC;

/** Comment une erreur se découvre : d'un coup d'œil, sur un relevé, ou en connaissant l'espèce. */
export type FaultKind = 'seen' | 'read' | 'known';
export const FAULT_KIND: Record<FaultCode, FaultKind> = {
  size_small: 'read',
  ground_avoid: 'known',
  ground_shallow: 'known',
  shelter_none: 'seen',
  shelter_one_end: 'known',
  shelter_no_humid: 'known',
  branches_missing: 'seen',
  wheel_small: 'known',
  nest_missing: 'seen',
  platform_missing: 'seen',
  heat_low: 'read',
  heat_high: 'read',
  cool_high: 'read',
  air_low: 'read',
  air_high: 'read',
  water_cold: 'read',
  water_hot: 'read',
  ph_low: 'read',
  salinity_high: 'read',
  humidity_low: 'read',
  humidity_high: 'read',
  uvb_missing: 'seen',
  flow_strong: 'seen',
  dish_missing: 'seen',
  lid_missing: 'seen',
  lid_airtight: 'known',
  company_few: 'known',
  company_many: 'known',
};

/** Une erreur que les sources prouvent pour une espèce (docs/HABITAT-JEU.json). */
export interface Proof {
  fault: FaultCode;
  /** Où lire l'explication : `warnings.<code>`, `items.<code>` (textes de l'atelier) ou `reasons.<code>`. */
  text: string;
  source: string;
  /** Sols concernés par `ground_avoid`. */
  types?: string[];
  /** Mesure minimale lue dans la citation (diamètre de la roue, en centimètres). */
  atLeast?: number;
  /** L'erreur ne vaut que pour des mâles : le jeu le dit. */
  males?: boolean;
}

/** Une préférence ou une suggestion de la source : jamais une erreur, un conseil après la réponse. */
export interface Advice {
  topic: Topic;
  /** `advice.<code>`. */
  text: string;
  source: string;
}

/** Réglages de l'habitat correct, là où les sources divergent (docs/HABITAT-JEU.json, `right`). */
export interface RightChoice {
  unjudged?: Topic[];
  /** Les sources s'accordent sur l'erreur, pas sur la bonne valeur : jamais donné pour correct. */
  contested?: Topic[];
  width?: number;
  height?: number;
  /** Plage du jour, quand la source en publie une autre pour la nuit ou la brumisation. */
  dayHumidity?: [number, number];
  /** Sols à mélanger, jamais proposés seuls. */
  partGrounds?: string[];
  company?: number;
  basking?: number;
  cool?: number;
  humidity?: number;
}

export type Lid = 'closed' | 'open' | 'airtight';

/** `null` : rien à en dire pour cette espèce, donc rien n'est affiché ni jugé. */
export interface HabitatState {
  speciesId: string;
  variant: number;
  dimensions: Dimensions;
  ground: { type: string; depthCm: number | null };
  company: number | null;
  males: boolean;
  /** Codes d'aménagement ou de matériel retirés de la scène. */
  missing: string[];
  lid: Lid | null;
  waterTemp: number | null;
  heater: boolean | null;
  basking: number | null;
  cool: number | null;
  air: number | null;
  humidity: number | null;
  uvb: boolean | null;
  flow: 'gentle' | 'strong' | null;
  ph: number | null;
  salinity: number | null;
  wheelCm: number | null;
}

export interface Fault {
  topic: Topic;
  code: FaultCode;
  proof: Proof;
  /** Tirage entre 0 et 1 : la forme prise par l'erreur. */
  pick: number;
}

export interface Scenario {
  speciesId: string;
  /** L'habitat tel qu'on le trouve, puis tel qu'il devrait être. */
  found: HabitatState;
  right: HabitatState;
  faults: Fault[];
  /** Lignes de la liste : les erreurs et d'autres éléments, tous conformes. */
  rows: Topic[];
  /** Le nombre d'erreurs est annoncé avant de chercher. */
  announced: boolean;
  advice: Advice | null;
}

export const SCOPES = ['all', 'water', 'land'] as const;
/** Milieux d'une partie libre : tous, aquariums ou terrariums. */
export type Scope = (typeof SCOPES)[number];

export interface Judgement {
  found: Topic[];
  missed: Topic[];
  wrong: Topic[];
}
