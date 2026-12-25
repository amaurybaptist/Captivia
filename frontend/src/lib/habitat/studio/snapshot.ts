/**
 * Un projet d'habitat : l'espèce, la taille, la variante, les cases cochées, les notes et, seulement
 * s'ils ont été déplacés, les éléments de décor. La scène se recalcule toujours depuis ces données.
 */
import { clampItem } from './layout';
import { clampDimension, validDimensions } from './sizing';
import { DIMENSION_LIMIT, type Dimensions, type SceneItem, type SceneKind, type Vec3 } from './types';

export const SNAPSHOT_VERSION = 3;
export const MAX_ITEMS = 80;
export const MAX_NOTES = 3000;

export interface HabitatSnapshot {
  version: 3;
  speciesId: string;
  dimensions: Dimensions;
  variant: number;
  animalId: string;
  /** `null` : disposition proposée, non modifiée. */
  items: SceneItem[] | null;
  checked: string[];
  notes: string;
}

const KINDS = new Set<SceneKind>([
  'rock', 'live_rock', 'driftwood', 'branch', 'ribbon_plant', 'stem_plant', 'broad_plant', 'fern', 'moss', 'floating_plant', 'cork_hide', 'cave',
  'cork_panel', 'dish', 'ledge', 'platform', 'heater', 'filter', 'pump', 'skimmer', 'lamp', 'uvb', 'led', 'probe', 'mister', 'wheel', 'nest_box', 'leaf_litter',
  'perch', 'swing', 'shelf', 'hay_rack', 'feeder', 'shelter', 'tunnel', 'toy', 'sand_bath', 'pool', 'tree', 'climbing_frame',
]);
/** Demi-côté du plus grand enclos, en mètres. */
const REACH = DIMENSION_LIMIT / 200;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const vec3 = (value: unknown, min: number, max: number): value is Vec3 => Array.isArray(value) && value.length === 3 && value.every((n) => finite(n, min, max));

/** Anciens modèles du concepteur (projets enregistrés avant l'atelier) et leur espèce d'aujourd'hui. */
const LEGACY_PROFILES: Record<string, string> = { marine: 'clownfish' };

function parseItem(input: unknown): SceneItem | null {
  if (!isRecord(input)) return null;
  const { id, code, kind, position, size, rotation, locked, custom } = input;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return null;
  if (typeof code !== 'string' || !/^[a-z0-9_]{1,40}$/.test(code)) return null;
  if (typeof kind !== 'string' || !KINDS.has(kind as SceneKind)) return null;
  if (!vec3(position, -REACH, REACH) || !vec3(size, 0.003, 5) || !finite(rotation, -7, 7)) return null;
  if (typeof locked !== 'boolean' || typeof custom !== 'boolean') return null;
  return { id, code, kind: kind as SceneKind, position: [...position] as Vec3, size: [...size] as Vec3, rotation, locked, custom };
}

/** Relit un projet (compte, appareil, fichier importé). `null` si la forme ou une borne ne convient pas. */
export function parseSnapshot(input: unknown, knownSpecies: ReadonlySet<string>): HabitatSnapshot | null {
  if (!isRecord(input)) return null;
  const d = input.dimensions;
  if (!isRecord(d)) return null;
  const dimensions = { width: Number(d.width), depth: Number(d.depth), height: Number(d.height) };
  if (!validDimensions(dimensions)) return null;
  const base = {
    dimensions,
    variant: Number.isSafeInteger(input.variant) && (input.variant as number) >= 0 && (input.variant as number) <= 99999 ? (input.variant as number) : 0,
    animalId: typeof input.animalId === 'string' ? input.animalId.slice(0, 100) : '',
    notes: typeof input.notes === 'string' ? input.notes.slice(0, MAX_NOTES) : '',
  };
  // Version 2 : textes français enregistrés avec chaque objet. On garde l'espèce, la taille et les notes ;
  // la disposition est recalculée, les cases cochées d'alors n'ont pas d'équivalent sûr.
  if (input.version === 1 || input.version === 2) {
    const legacy = typeof input.profileId === 'string' ? (LEGACY_PROFILES[input.profileId] ?? input.profileId) : '';
    return knownSpecies.has(legacy) ? { version: 3, speciesId: legacy, ...base, items: null, checked: [] } : null;
  }
  if (input.version !== SNAPSHOT_VERSION) return null;
  if (typeof input.speciesId !== 'string' || !knownSpecies.has(input.speciesId)) return null;
  if (!Array.isArray(input.checked) || input.checked.length > 100 || !input.checked.every((code) => typeof code === 'string' && code.length <= 60)) return null;
  let items: SceneItem[] | null = null;
  if (input.items !== null && input.items !== undefined) {
    if (!Array.isArray(input.items) || input.items.length > MAX_ITEMS) return null;
    const parsed = input.items.map(parseItem);
    if (parsed.some((item) => item === null)) return null;
    const ids = new Set(parsed.map((item) => item!.id));
    if (ids.size !== parsed.length) return null;
    items = parsed.map((item) => clampItem(item!, dimensions));
  }
  return { version: 3, speciesId: input.speciesId, ...base, items, checked: [...new Set(input.checked as string[])] };
}

export function newSnapshot(speciesId: string, dimensions: Dimensions, animalId = ''): HabitatSnapshot {
  return { version: 3, speciesId, dimensions: { ...dimensions }, variant: 0, animalId, items: null, checked: [], notes: '' };
}

/** Lien partageable : l'espèce et la taille, rien de personnel. */
export function toQuery(snapshot: Pick<HabitatSnapshot, 'speciesId' | 'dimensions' | 'variant'>): string {
  const params = new URLSearchParams({
    espece: snapshot.speciesId,
    l: String(snapshot.dimensions.width),
    p: String(snapshot.dimensions.depth),
    h: String(snapshot.dimensions.height),
  });
  if (snapshot.variant > 0) params.set('v', String(snapshot.variant));
  return params.toString();
}

export function fromQuery(params: Pick<URLSearchParams, 'get'>, knownSpecies: ReadonlySet<string>): { speciesId: string; dimensions: Dimensions | null; variant: number } | null {
  const speciesId = params.get('espece');
  if (!speciesId || !knownSpecies.has(speciesId)) return null;
  const sides = ['l', 'p', 'h'].map((key) => Number(params.get(key) ?? Number.NaN));
  const variant = Number(params.get('v') ?? 0);
  return {
    speciesId,
    dimensions: sides.every((n) => Number.isFinite(n) && n > 0)
      ? { width: clampDimension(sides[0], DIMENSION_LIMIT), depth: clampDimension(sides[1], DIMENSION_LIMIT), height: clampDimension(sides[2], DIMENSION_LIMIT) }
      : null,
    variant: Number.isSafeInteger(variant) && variant >= 0 && variant <= 99999 ? variant : 0,
  };
}
