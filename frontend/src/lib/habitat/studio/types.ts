/**
 * Atelier d'habitat : types partagés par les calculs, la scène 3D, la liste et la sauvegarde.
 * Aucun texte ici : tout ce qui s'affiche passe par un code, traduit sous `habitatStudio.*`.
 */

export const HABITAT_LAYOUTS = ['freshwater', 'marine', 'terrestrial', 'arboreal', 'paludarium', 'burrowing', 'pond', 'cage', 'aviary', 'enclosure'] as const;
export type HabitatLayout = (typeof HABITAT_LAYOUTS)[number];

export type AnimalGroup = 'fish' | 'reptile' | 'amphibian' | 'invertebrate' | 'mammal' | 'bird';

/** Dimensions intérieures en centimètres : longueur (gradient, nage), profondeur, hauteur. */
export interface Dimensions {
  width: number;
  depth: number;
  height: number;
}

/** Bornes de saisie de l'atelier, en centimètres : cuves, terrariums et cages. Volières et enclos vont plus loin (`maxSide`). */
export const DIMENSION_MIN = 10;
export const DIMENSION_MAX = 300;
/** Le plus grand côté qu'un projet peut avoir, tous milieux confondus (miroir du serveur). */
export const DIMENSION_LIMIT = 10000;

/** Taille publiée par une source. `width/depth/height` ou `litres` peuvent manquer. */
export interface SizeReference {
  width: number | null;
  depth: number | null;
  height: number | null;
  litres: number | null;
  /** Surface au sol, quand la source ne donne pas de côtés. */
  floorCm2?: number | null;
  /** Nombre d'animaux pour lequel la source donne cette taille. */
  forCount: number;
  source: string;
}

export interface WaterNeeds {
  tempMin: number | null;
  tempMax: number | null;
  phMin: number | null;
  phMax: number | null;
  hardnessMinDgh: number | null;
  hardnessMaxDgh: number | null;
  salinityMin: number | null;
  salinityMax: number | null;
  flow: 'still' | 'low' | 'moderate' | 'strong' | null;
  heater: 'required' | 'room_dependent' | 'not_recommended' | null;
}

export interface AirNeeds {
  baskingMin: number | null;
  baskingMax: number | null;
  warmMin: number | null;
  warmMax: number | null;
  coolMin: number | null;
  coolMax: number | null;
  nightMin: number | null;
  nightMax: number | null;
  humidityMin: number | null;
  humidityMax: number | null;
  uvb: 'required' | 'recommended' | 'not_needed' | null;
}

export interface Furnishing {
  code: string;
  required: boolean;
  source: string;
}

export interface HabitatSpecies {
  id: string;
  scientificName: string;
  synonyms: string[];
  names: Record<string, string>;
  group: AnimalGroup;
  layout: HabitatLayout;
  minimum: SizeReference | null;
  recommended: SizeReference | null;
  extraPerAnimal: { litres: number | null; floorCm2: number | null; source: string } | null;
  social: { mode: 'solitary' | 'pair' | 'group' | 'colony'; groupMin: number | null; source: string } | null;
  water: WaterNeeds | null;
  air: AirNeeds | null;
  light: { hoursMin: number | null; hoursMax: number | null; source: string } | null;
  substrate: { types: string[]; avoid: string[]; depthMinCm: number | null; source: string | null };
  furnishings: Furnishing[];
  cohabitation: { mode: 'alone' | 'same_species' | 'peaceful_community'; source: string } | null;
  /** Codes traduits sous `habitatStudio.warnings.<espèce>.<code>`. */
  warnings: { code: string; source: string }[];
  /** Longueur adulte courante, pour représenter l'animal à l'échelle dans la scène. */
  adultLengthCm: { min: number; max: number } | null;
  /** Pages consultées, sans doublon (la première porte la fiche). */
  sources: string[];
  /** Espèce du catalogue (`catalog.json`), sans guide détaillé : voir `catalog.ts`. */
  catalog?: {
    /** Fiche de l'espèce. */
    sheetId: number;
    /** Plage de température de l'air publiée sans distinguer point chaud et côté frais. */
    ambient: { min: number | null; max: number | null; source: string } | null;
    /** Animaux dessinés quand aucun effectif n'est publié : un repère de dessin, pas un conseil. */
    drawnCount: number;
    /** La taille publiée est celle de l'abri et de son aire d'exercice : la pâture s'y ajoute. */
    housing: boolean;
    /** Règlement européen, pour une espèce exotique envahissante. */
    euInvasive: string | null;
  };
}

export interface SizingRule {
  code: string;
  min: number | null;
  max: number | null;
  sources: string[];
}

/** Rôle visuel d'un élément de la scène : choisit la géométrie, jamais le texte. */
export type SceneKind =
  | 'rock'
  | 'live_rock'
  | 'driftwood'
  | 'branch'
  | 'ribbon_plant'
  | 'stem_plant'
  | 'broad_plant'
  | 'fern'
  | 'moss'
  | 'floating_plant'
  | 'cork_hide'
  | 'cave'
  | 'cork_panel'
  | 'dish'
  | 'ledge'
  | 'platform'
  | 'heater'
  | 'filter'
  | 'pump'
  | 'skimmer'
  | 'lamp'
  | 'uvb'
  | 'led'
  | 'probe'
  | 'mister'
  | 'wheel'
  | 'nest_box'
  | 'leaf_litter'
  | 'perch'
  | 'swing'
  | 'shelf'
  | 'hay_rack'
  | 'feeder'
  | 'shelter'
  | 'tunnel'
  | 'toy'
  | 'sand_bath'
  | 'pool'
  | 'tree'
  | 'climbing_frame';

export type Vec3 = [number, number, number];

export interface SceneItem {
  id: string;
  /** Code du matériel ou de l'aménagement (`habitatStudio.items.<code>`). */
  code: string;
  kind: SceneKind;
  /** Mètres. Origine au centre du fond ; `y` est la base de l'objet, `z` positif vers l'avant. */
  position: Vec3;
  size: Vec3;
  rotation: number;
  /** Équipement technique : sa place dépend de sa notice, il ne se déplace pas à la main. */
  locked: boolean;
  /** Ajouté par la personne depuis le catalogue. */
  custom: boolean;
}

export type Fit = 'too_small' | 'minimum' | 'met' | 'comfortable' | 'unknown';

export type QuantityUnit = 'L' | 'kg' | 'W' | 'L/h' | 'cm' | '°C' | '%' | 'h' | 'weeks' | 'animals' | 'cm2' | 'months' | 'mg/l' | 'pH' | 'dGH' | 'sg';

export interface Quantity {
  min: number;
  max: number;
  unit: QuantityUnit;
}

export type ChecklistGroup = 'enclosure' | 'heat' | 'light' | 'water' | 'ground' | 'decor' | 'monitoring' | 'before';
export const CHECKLIST_GROUPS: ChecklistGroup[] = ['enclosure', 'heat', 'light', 'water', 'ground', 'decor', 'monitoring', 'before'];

export interface ChecklistEntry {
  code: string;
  group: ChecklistGroup;
  required: boolean;
  /** Nombre d'exemplaires (absent : un seul, ou sans objet). */
  count?: number;
  quantity?: Quantity;
  /** Précision traduite sous `habitatStudio.details.<code>` (type de sol, par exemple). */
  details?: string[];
  source?: string;
  /** Élément correspondant dans la scène, pour relier la liste au repère numéroté. */
  sceneItemId?: string;
}
