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
}

export type Lid = 'closed' | 'open' | 'airtight';

/** `null` : rien à en dire pour cette espèce, donc rien n'est affiché ni jugé. */
export interface HabitatState {
  speciesId: string;
  variant: number;
  dimensions: Dimensions;
  ground: { type: string; depthCm: number | null };
  company: number | null;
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

export interface Scenario {
  speciesId: string;
  /** L'habitat tel qu'on le trouve, puis tel qu'il devrait être. */
  found: HabitatState;
  right: HabitatState;
  faults: { topic: Topic; code: FaultCode; proof: Proof }[];
  /** Lignes de la liste : les erreurs et d'autres éléments, tous conformes. */
  rows: Topic[];
  /** Le nombre d'erreurs est annoncé avant de chercher. */
  announced: boolean;
}

export const SCOPES = ['all', 'water', 'land'] as const;
/** Milieux d'une partie libre : tous, aquariums ou terrariums. */
export type Scope = (typeof SCOPES)[number];

export interface Judgement {
  found: Topic[];
  missed: Topic[];
  wrong: Topic[];
}
