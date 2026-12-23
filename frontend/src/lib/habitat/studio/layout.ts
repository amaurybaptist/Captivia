/**
 * Disposition de la scène : place le matériel et le décor d'une espèce dans une cuve donnée.
 * C'est un dessin d'aménagement, pas une simulation thermique ni hydraulique. Déterministe : la même
 * espèce, la même taille et la même variante donnent toujours la même scène.
 */
import { computeSizing, heatSource, holdsWater, isAquatic, type RuleSet, type Sizing } from './sizing';
import type { Dimensions, HabitatSpecies, SceneItem, SceneKind, Vec3 } from './types';

/** Éléments techniques dont l'emplacement suit la notice : ils ne se déplacent pas à la main. */
const LOCKED = new Set<SceneKind>(['heater', 'filter', 'pump', 'skimmer', 'lamp', 'uvb', 'led', 'probe', 'mister']);
/** Éléments posés à l'extérieur, au-dessus de la cuve. */
export const OUTSIDE = new Set<SceneKind>(['lamp', 'uvb', 'led']);

function seeded(seed: number) {
  let state = (seed * 2654435761) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function footprint(item: Pick<SceneItem, 'size' | 'rotation'>): [number, number] {
  const c = Math.abs(Math.cos(item.rotation));
  const s = Math.abs(Math.sin(item.rotation));
  return [item.size[0] * c + item.size[2] * s, item.size[2] * c + item.size[0] * s];
}

/** Hauteur du sol sous un point : il monte doucement vers l'arrière dans un aquarium. */
export function groundHeight(sizing: Pick<Sizing, 'substrateCm'>, species: Pick<HabitatSpecies, 'layout'>, d: Dimensions, z: number): number {
  const base = Math.max(0.004, sizing.substrateCm / 100);
  if (!isAquatic(species) || sizing.substrateCm === 0) return base;
  const back = clamp(0.5 - z / (d.depth / 100), 0, 1);
  return base * (1 + back * 0.9);
}

/** Garde un élément entièrement dans la cuve (réduit s'il le faut, sans toucher aux équipements extérieurs). */
export function clampItem(item: SceneItem, d: Dimensions): SceneItem {
  const w = d.width / 100;
  const h = d.height / 100;
  const z = d.depth / 100;
  const [fw, fd] = footprint(item);
  const ratio = Math.min(1, (w - 0.01) / fw, (z - 0.01) / fd);
  const size: Vec3 = [item.size[0] * ratio, Math.min(item.size[1], h - 0.01), item.size[2] * ratio];
  const next = { ...item, size };
  const [rw, rd] = footprint(next);
  const outside = OUTSIDE.has(item.kind);
  next.position = [
    clamp(item.position[0], -w / 2 + rw / 2 + 0.003, w / 2 - rw / 2 - 0.003),
    outside ? item.position[1] : clamp(item.position[1], 0, Math.max(0, h - size[1] - 0.003)),
    clamp(item.position[2], -z / 2 + rd / 2 + 0.003, z / 2 - rd / 2 - 0.003),
  ];
  return next;
}

/** Où se tient l'animal posé : sur sa plateforme, sa branche, sinon au centre dégagé. */
export function restingSpot(species: HabitatSpecies, d: Dimensions, sizing: Pick<Sizing, 'substrateCm'>, items: SceneItem[], index = 0): { position: Vec3; rotation: Vec3 } | null {
  const platform = items.find((item) => item.kind === 'platform');
  const branches = species.layout === 'arboreal' ? items.filter((item) => item.kind === 'branch') : [];
  if (branches.length) {
    const branch = branches[index % branches.length];
    // Le premier au milieu de chaque branche, les suivants plus haut puis plus bas.
    const along = [0, 0.24, -0.24][Math.floor(index / branches.length)];
    if (along === undefined) return null;
    const [w, h] = branch.size;
    return {
      position: [branch.position[0] + along * w * Math.cos(branch.rotation), branch.position[1] + h * (0.5 + along) + 0.012, branch.position[2] - along * w * Math.sin(branch.rotation)],
      rotation: [0, branch.rotation, Math.atan2(h, w) * 0.92],
    };
  }
  if (index > 0) return null;
  if (platform) return { position: [platform.position[0], platform.position[1] + platform.size[1], platform.position[2]], rotation: [0, 0.5, 0] };
  const pz = (d.depth / 100) * 0.24;
  return { position: [(d.width / 100) * 0.06, groundHeight(sizing, species, d, pz) + 0.002, pz], rotation: [0, 0.5, 0] };
}

export interface Scene {
  items: SceneItem[];
  sizing: Sizing;
}

export function buildScene(species: HabitatSpecies, d: Dimensions, rules: RuleSet, variant = 0): Scene {
  const sizing = computeSizing(species, d, rules);
  const w = d.width / 100;
  const h = d.height / 100;
  const z = d.depth / 100;
  const random = seeded(variant + 1);
  const mirror = variant % 2 === 0 ? 1 : -1;
  const has = (code: string) => species.furnishings.some((f) => f.code === code);
  const water = sizing.waterLevelCm === null ? null : sizing.waterLevelCm / 100;
  const items: SceneItem[] = [];
  const counts = new Map<string, number>();

  /** `x` et `zz` : fractions de la demi-longueur et de la demi-profondeur (−1 à 1). `y` absent : posé au sol. */
  const add = (code: string, kind: SceneKind, x: number, zz: number, size: Vec3, options: { y?: number; rotation?: number; sink?: number } = {}) => {
    const n = (counts.get(code) ?? 0) + 1;
    counts.set(code, n);
    const pz = zz * (z / 2);
    const y = options.y ?? groundHeight(sizing, species, d, pz) - (options.sink ?? 0);
    items.push(
      clampItem(
        {
          id: `${code}-${n}`,
          code,
          kind,
          position: [x * mirror * (w / 2), y, pz],
          size,
          rotation: options.rotation ?? 0,
          locked: LOCKED.has(kind),
          custom: false,
        },
        d,
      ),
    );
  };

  /** Plantes d'arrière-plan : leur nombre suit la longueur de la cuve. */
  const background = (code: string, kind: SceneKind, spacing: number, height: () => number, width: number) => {
    const n = clamp(Math.round(w / spacing), 2, 14);
    for (let i = 0; i < n; i += 1) {
      const x = -0.9 + (1.8 * (i + 0.5)) / n + (random() - 0.5) * 0.12;
      // Laisse respirer le centre : la composition s'ouvre au tiers.
      if (n > 4 && Math.abs(x - 0.3) < 0.12) continue;
      add(code, kind, x, -0.72 + (random() - 0.5) * 0.24, [width, height(), Math.min(width, z * 0.3)], { rotation: random() * Math.PI });
    }
  };

  if (isAquatic(species)) {
    const column = (water ?? h) - sizing.substrateCm / 100;
    if (species.layout === 'marine') {
      add('live_rock', 'live_rock', -0.42, -0.2, [w * 0.36, column * 0.58, z * 0.5], { sink: 0.01 });
      add('live_rock', 'live_rock', 0.4, -0.3, [w * 0.26, column * 0.4, z * 0.42], { sink: 0.01, rotation: 0.6 });
      if (w > 0.9) add('live_rock', 'live_rock', 0.02, -0.55, [w * 0.18, column * 0.26, z * 0.28], { sink: 0.01, rotation: 1.4 });
      add('circulation_pump', 'pump', 0.93, 0.1, [0.06, 0.06, 0.06], { y: column * 0.72 });
      add('skimmer', 'skimmer', -0.9, -0.8, [0.07, Math.min(h * 0.62, 0.42), 0.07], { y: Math.max(0.06, h * 0.3) });
    } else {
      if (has('driftwood')) add('driftwood', 'driftwood', -0.22, -0.18, [Math.min(w * 0.44, 0.55), column * 0.52, Math.min(z * 0.5, 0.26)], { sink: 0.012, rotation: 0.35 + random() * 0.4 });
      if (has('smooth_rocks') || !has('driftwood')) {
        const s = Math.min(w * 0.17, 0.2);
        add('smooth_rocks', 'rock', 0.34, -0.12, [s, s * 0.72, s * 0.8], { sink: 0.012, rotation: random() * 3 });
        add('smooth_rocks', 'rock', 0.52, 0.12, [s * 0.55, s * 0.36, s * 0.5], { sink: 0.008, rotation: random() * 3 });
      }
      if (has('caves')) {
        const s = clamp((species.adultLengthCm?.max ?? 8) / 100, 0.08, 0.26);
        add('caves', 'cave', 0.55, 0.2, [s * 1.15, s * 0.6, s * 1.15], { rotation: -0.5 });
      }
      if (has('live_plants') || has('vertical_cover')) {
        background('live_plants', 'ribbon_plant', 0.09, () => column * (0.62 + random() * 0.4), 0.075);
        add('live_plants', 'stem_plant', -0.72, -0.25, [0.09, column * 0.5, 0.09]);
        add('live_plants', 'stem_plant', 0.78, -0.3, [0.1, column * 0.6, 0.1]);
        if (w >= 0.55) add('live_plants', 'broad_plant', 0.12, -0.35, [0.14, Math.min(column * 0.42, 0.18), 0.14]);
      }
      if (has('moss')) {
        add('moss', 'moss', -0.32, 0.25, [Math.min(w * 0.14, 0.14), 0.035, Math.min(z * 0.28, 0.1)]);
        add('moss', 'moss', 0.22, 0.42, [Math.min(w * 0.1, 0.1), 0.025, Math.min(z * 0.22, 0.08)]);
      }
      if (has('floating_plants') && water !== null) {
        const n = clamp(Math.round(w / 0.12), 3, 12);
        for (let i = 0; i < n; i += 1) add('floating_plants', 'floating_plant', -0.85 + random() * 1.1, -0.7 + random() * 1.2, [0.05, 0.02, 0.05], { y: water - 0.006, rotation: random() * 6 });
      }
      if (has('leaf_litter')) add('leaf_litter', 'leaf_litter', -0.05, 0.45, [Math.min(w * 0.3, 0.3), 0.012, z * 0.3]);
    }
    if (sizing.filterLitresPerHour) add('filter', 'filter', -0.94, -0.74, [clamp(w * 0.07, 0.045, 0.1), Math.min(column * 0.62, 0.3), 0.055], { y: Math.max(0.05, (water ?? h) - Math.min(column * 0.62, 0.3) - 0.02) });
    if (sizing.heaterWatts && species.water?.heater === 'required') add('heater', 'heater', 0.95, -0.84, [0.022, Math.min(column * 0.7, 0.32), 0.022], { y: sizing.substrateCm / 100 + 0.05 });
    add('thermometer', 'probe', 0.96, 0.5, [0.018, 0.09, 0.018], { y: (water ?? h) - 0.12 });
    add('led', 'led', 0, -0.1, [w * 0.86, 0.018, Math.min(0.09, z * 0.3)], { y: h + 0.055 });
  } else if (species.layout === 'paludarium') {
    const level = water ?? h * 0.6;
    const land = Math.min(w * 0.3, 0.45);
    add('basking_platform', 'platform', -0.72, -0.2, [land, 0.03, z * 0.56], { y: level + 0.004 });
    add('driftwood', 'driftwood', 0.18, -0.3, [w * 0.36, level * 0.7, z * 0.34], { sink: 0.01, rotation: 0.5 });
    add('smooth_rocks', 'rock', 0.5, 0.25, [w * 0.14, w * 0.09, w * 0.12], { sink: 0.01 });
    if (has('caves')) add('caves', 'cave', 0.1, 0.3, [0.2, 0.1, 0.2]);
    background('live_plants', 'ribbon_plant', 0.13, () => level * (0.5 + random() * 0.35), 0.08);
    add('filter', 'filter', 0.94, -0.74, [0.08, Math.min(level * 0.7, 0.28), 0.06], { y: Math.max(0.04, level * 0.2) });
    if (sizing.heaterWatts && species.water?.heater === 'required') add('heater', 'heater', 0.7, -0.88, [0.022, Math.min(level * 0.7, 0.28), 0.022], { y: 0.05 });
    add('thermometer', 'probe', 0.96, 0.5, [0.018, 0.09, 0.018], { y: level * 0.5 });
    if (heatSource(species) === 'lamp') add('heat_lamp', 'lamp', -0.72, -0.2, [0.14, 0.11, 0.14], { y: h + 0.02 });
    if (species.air?.uvb && species.air.uvb !== 'not_needed') add('uvb', 'uvb', -0.3, -0.45, [clamp(sizing.uvbLengthCm ? (sizing.uvbLengthCm.max + sizing.uvbLengthCm.min) / 200 : w * 0.5, 0.15, w * 0.95), 0.028, 0.05], { y: h + 0.02 });
  } else {
    const body = (species.adultLengthCm?.max ?? 20) / 100;
    const snake = /^(corn|python|hognose)$/.test(species.id);
    const den = snake ? clamp(body * 0.24, 0.18, 0.42) : clamp(body * 1.05, 0.1, 0.34);
    const hide: Vec3 = [Math.min(den * 1.2, w * 0.28), Math.min(den * 0.5, h * 0.24), Math.min(den, z * 0.42)];
    const heated = heatSource(species) === 'lamp';

    if (species.layout === 'arboreal') {
      const n = has('climbing_branches') || has('anchor_points') ? 3 : 2;
      add('climbing_branches', 'branch', -0.12, -0.12, [w * 0.86, h * 0.62, 0.05], { y: h * 0.12, rotation: 0.35 });
      if (n > 2) add('climbing_branches', 'branch', 0.2, 0.05, [w * 0.7, h * 0.34, 0.035], { y: h * 0.42, rotation: -0.5 });
      if (has('cork_bark')) add('cork_bark', 'cork_panel', 0.62, -0.78, [w * 0.26, h * 0.68, 0.05], { y: h * 0.1 });
      background('live_plants', 'fern', 0.22, () => clamp(h * 0.34, 0.1, 0.42), clamp(w * 0.5, 0.14, 0.4));
      const tiers = clamp(Math.round(h / 0.3), 1, 4);
      for (let i = 0; i < tiers; i += 1) add('vertical_cover', 'broad_plant', i % 2 ? 0.66 : -0.68, -0.62, [w * 0.34, clamp(h * 0.2, 0.08, 0.24), Math.min(z * 0.36, 0.24)], { y: h * (0.28 + i * (0.52 / tiers)), rotation: i });
      if (has('water_dish')) add('water_dish', 'dish', 0.5, 0.5, [clamp(w * 0.2, 0.05, 0.14), 0.025, clamp(w * 0.2, 0.05, 0.14)]);
      if (species.id === 'crested' || species.id === 'daygecko') add('feeding_ledge', 'ledge', 0.74, 0.1, [0.09, 0.03, 0.07], { y: h * 0.52 });
      if (has('hide_cool') || has('hide_warm') || has('hide_humid')) add('hide_cool', 'cork_hide', -0.5, 0.2, hide);
    } else {
      // Sol : refuges répartis d'un bout à l'autre du gradient, chaud à gauche (avant la symétrie).
      if (has('hide_warm')) add('hide_warm', 'cork_hide', -0.66, -0.4, hide, { rotation: 0.15 });
      if (has('hide_cool')) add('hide_cool', 'cork_hide', 0.68, -0.38, hide, { rotation: -0.2 });
      if (has('hide_humid')) add('hide_humid', 'cave', 0.04, -0.42, [hide[0] * 0.8, hide[1], hide[2] * 0.85]);
      else if (has('caves')) add('caves', 'cave', 0.04, -0.42, [hide[0] * 0.8, hide[1], hide[2] * 0.85]);
      if (has('basking_platform') || (heated && !snake && species.group === 'reptile')) {
        const s = clamp(body * 0.9, 0.12, w * 0.24);
        add('basking_platform', 'rock', -0.6, 0.36, [s, Math.min(s * 0.4, h * 0.16), Math.min(s * 0.8, z * 0.36)], { sink: 0.01 });
      }
      // Avec une roue au centre, les branches passent du côté libre.
      if (has('climbing_branches')) add('climbing_branches', 'branch', has('wheel') ? 0.62 : 0.02, -0.55, [w * (has('wheel') ? 0.32 : 0.62), Math.min(h * 0.42, 0.4), 0.05], { y: sizing.substrateCm / 100, rotation: 0.12 });
      if (has('cork_bark') && !has('hide_warm')) add('cork_bark', 'cork_hide', -0.5, -0.1, hide, { rotation: 0.3 });
      if (has('water_dish') || !has('large_water_area')) {
        const s = clamp(snake ? body * 0.2 : body * 0.6, 0.05, Math.min(0.32, w * 0.24));
        add('water_dish', 'dish', 0.62, 0.45, [s, clamp(s * 0.24, 0.015, 0.07), Math.min(s, z * 0.4)]);
      }
      if (has('large_water_area')) add('large_water_area', 'dish', 0.6, 0.3, [w * 0.3, 0.05, z * 0.5]);
      if (has('wheel')) add('wheel', 'wheel', 0.05, -0.45, [0.3, 0.31, 0.12]);
      if (has('nest_box')) add('nest_box', 'nest_box', -0.62, -0.35, [0.2, 0.13, 0.16], { rotation: 0.2 });
      if (has('live_plants')) background('live_plants', 'fern', 0.26, () => clamp(h * 0.42, 0.08, 0.3), 0.2);
      else if (has('vertical_cover')) background('vertical_cover', 'fern', 0.36, () => clamp(h * 0.34, 0.08, 0.26), 0.18);
      if (has('smooth_rocks')) add('smooth_rocks', 'rock', 0.3, 0.3, [w * 0.1, w * 0.05, w * 0.08], { sink: 0.006 });
      if (has('leaf_litter')) add('leaf_litter', 'leaf_litter', 0.1, 0.35, [w * 0.44, 0.014, z * 0.4]);
      if (has('moss')) add('moss', 'moss', -0.2, 0.3, [w * 0.18, 0.03, z * 0.24]);
    }
    if (heated) add('heat_lamp', 'lamp', -0.62, 0.05, [clamp(w * 0.16, 0.09, 0.18), 0.12, clamp(w * 0.16, 0.09, 0.18)], { y: h + 0.02 });
    if (species.air?.uvb && species.air.uvb !== 'not_needed') {
      const length = sizing.uvbLengthCm ? (sizing.uvbLengthCm.min + sizing.uvbLengthCm.max) / 200 : w * 0.5;
      add('uvb', 'uvb', -0.94 + length / w, -0.5, [Math.min(length, w * 0.96), 0.028, 0.05], { y: h + 0.02 });
    }
    if (species.group !== 'mammal') {
      add('thermometer', 'probe', -0.94, -0.92, [0.045, 0.045, 0.014], { y: Math.min(h * 0.35, 0.3) });
      if (species.air?.humidityMin !== null && species.air?.humidityMin !== undefined) add('hygrometer', 'probe', 0.92, -0.92, [0.045, 0.045, 0.014], { y: h * 0.45 });
    }
    if (has('misting')) add('misting', 'mister', 0.4, -0.6, [0.03, 0.03, 0.03], { y: h - 0.04 });
  }
  return { items, sizing };
}

/** Le catalogue d'ajout de la version Premium : uniquement du décor, jamais un équipement technique. */
export const DECOR_CATALOG: { code: string; kind: SceneKind; size: Vec3; layouts: HabitatSpecies['layout'][] }[] = [
  { code: 'smooth_rocks', kind: 'rock', size: [0.14, 0.09, 0.12], layouts: ['freshwater', 'marine', 'paludarium', 'terrestrial', 'burrowing'] },
  { code: 'driftwood', kind: 'driftwood', size: [0.32, 0.18, 0.16], layouts: ['freshwater', 'paludarium', 'terrestrial'] },
  { code: 'climbing_branches', kind: 'branch', size: [0.45, 0.24, 0.05], layouts: ['terrestrial', 'arboreal', 'paludarium'] },
  { code: 'live_plants', kind: 'ribbon_plant', size: [0.08, 0.24, 0.08], layouts: ['freshwater', 'paludarium'] },
  { code: 'live_plants', kind: 'fern', size: [0.22, 0.2, 0.22], layouts: ['terrestrial', 'arboreal', 'burrowing'] },
  { code: 'hide_cool', kind: 'cork_hide', size: [0.24, 0.1, 0.18], layouts: ['terrestrial', 'arboreal', 'burrowing'] },
  { code: 'caves', kind: 'cave', size: [0.16, 0.09, 0.16], layouts: ['freshwater', 'paludarium', 'marine'] },
  { code: 'water_dish', kind: 'dish', size: [0.14, 0.03, 0.14], layouts: ['terrestrial', 'arboreal', 'burrowing'] },
  { code: 'moss', kind: 'moss', size: [0.12, 0.03, 0.1], layouts: ['freshwater', 'paludarium', 'arboreal', 'terrestrial'] },
];

/** Deux volumes solides se croisent : signalé, jamais corrigé d'office. */
const SOLID = new Set<SceneKind>(['rock', 'live_rock', 'cork_hide', 'cave', 'dish', 'filter', 'heater', 'pump', 'skimmer', 'wheel', 'nest_box', 'platform']);
export function overlaps(items: SceneItem[]): [SceneItem, SceneItem][] {
  const solid = items.filter((item) => SOLID.has(item.kind));
  const pairs: [SceneItem, SceneItem][] = [];
  for (let a = 0; a < solid.length; a += 1) {
    for (let b = a + 1; b < solid.length; b += 1) {
      const [aw, ad] = footprint(solid[a]);
      const [bw, bd] = footprint(solid[b]);
      const [p, q] = [solid[a], solid[b]];
      const apart =
        Math.abs(p.position[0] - q.position[0]) >= (aw + bw) / 2 - 0.02 ||
        Math.abs(p.position[2] - q.position[2]) >= (ad + bd) / 2 - 0.02 ||
        p.position[1] >= q.position[1] + q.size[1] - 0.01 ||
        q.position[1] >= p.position[1] + p.size[1] - 0.01;
      if (!apart) pairs.push([p, q]);
    }
  }
  return pairs;
}

export { holdsWater, isAquatic };
