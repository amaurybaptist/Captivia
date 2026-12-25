/**
 * La liste complète de ce qu'il faut pour une espèce et une taille données. Chaque ligne porte un
 * code traduit et, quand une règle sourcée le permet, une quantité calculée. Aucun prix, aucune marque.
 */
import { heatSource, heaterChoice, holdsWater, isAquatic, isOpenAir, type RuleSet, type Sizing } from './sizing';
import type { ChecklistEntry, ChecklistGroup, HabitatSpecies, SceneItem } from './types';

/** Aménagements publiés pour l'espèce, rangés par rayon. Les absents (équipements) sont traités plus bas. */
const FURNISHING_GROUP: Record<string, ChecklistGroup> = {
  hide_warm: 'decor',
  hide_cool: 'decor',
  hide_humid: 'decor',
  basking_platform: 'decor',
  climbing_branches: 'decor',
  vertical_cover: 'decor',
  live_plants: 'decor',
  floating_plants: 'decor',
  moss: 'decor',
  leaf_litter: 'ground',
  caves: 'decor',
  driftwood: 'decor',
  smooth_rocks: 'decor',
  water_dish: 'decor',
  large_water_area: 'water',
  land_area: 'decor',
  misting: 'water',
  drainage_layer: 'ground',
  ventilation: 'enclosure',
  secure_lid: 'enclosure',
  wheel: 'decor',
  nest_box: 'decor',
  cork_bark: 'decor',
  anchor_points: 'decor',
  egg_site: 'decor',
  intake_guard: 'water',
  hides: 'decor',
  shelter: 'enclosure',
  pool: 'decor',
  perches: 'decor',
  bird_bath: 'decor',
  sand_bath: 'decor',
  chew_toys: 'decor',
  toys: 'decor',
  tunnels: 'decor',
  hay: 'decor',
  shelves: 'decor',
  climbing_structure: 'decor',
};

/** Ce que la première ligne de la liste nomme, selon le milieu. */
const ENCLOSURE_CODE: Partial<Record<HabitatSpecies['layout'], string>> = { cage: 'cage', aviary: 'aviary', enclosure: 'run', pond: 'pond_basin' };

const firstSource = (rules: RuleSet, ...codes: string[]) => {
  for (const code of codes) if (rules[code]?.sources[0]) return rules[code].sources[0];
  return undefined;
};

export function buildChecklist(species: HabitatSpecies, sizing: Sizing, rules: RuleSet, items: SceneItem[] = []): ChecklistEntry[] {
  const list: ChecklistEntry[] = [];
  const add = (entry: ChecklistEntry) => {
    if (list.some((existing) => existing.code === entry.code)) return;
    const drawn = items.filter((item) => item.code === entry.code && !item.custom);
    list.push({ ...entry, ...(drawn[0] ? { sceneItemId: drawn[0].id } : {}) });
  };
  const wet = holdsWater(species);
  const marine = species.layout === 'marine';
  const lowFlow = species.water?.flow === 'low' || species.water?.flow === 'still';
  const reference = species.recommended ?? species.minimum;

  const open = isOpenAir(species);
  add({ code: ENCLOSURE_CODE[species.layout] ?? (isAquatic(species) ? 'tank' : 'terrarium'), group: 'enclosure', required: true, ...(open ? {} : { quantity: { min: sizing.grossLitres, max: sizing.grossLitres, unit: 'L' as const } }), source: reference?.source });
  if (!open && species.layout !== 'pond') add({ code: 'stand', group: 'enclosure', required: true, ...(sizing.totalWeightKg ? { quantity: sizing.totalWeightKg } : {}), source: firstSource(rules, 'total_weight_kg_per_litre', 'stand_level') });

  // Eau
  if (wet) {
    if (sizing.filterLitresPerHour) add({ code: 'filter', group: 'water', required: true, quantity: sizing.filterLitresPerHour, source: firstSource(rules, marine ? 'marine_filter_turnover_per_hour' : lowFlow ? 'filter_turnover_low_flow' : 'filter_turnover_per_hour') });
    if (sizing.waterChangeLitres) add({ code: 'water_change_kit', group: 'water', required: true, quantity: sizing.waterChangeLitres, source: firstSource(rules, marine ? 'water_change_percent_week_marine' : 'water_change_percent_week') });
    add({ code: 'water_conditioner', group: 'water', required: true });
    if (marine) {
      add({ code: 'sea_salt', group: 'water', required: true });
      add({ code: 'circulation_pump', group: 'water', required: true, ...(sizing.circulationLitresPerHour ? { quantity: sizing.circulationLitresPerHour } : {}), source: firstSource(rules, 'marine_circulation_per_hour') });
      add({ code: 'skimmer', group: 'water', required: false });
      add({ code: 'live_rock', group: 'decor', required: true, source: firstSource(rules, 'live_rock_kg_per_litre') });
    }
  }

  // Chaleur
  if (sizing.heaterWatts) {
    const choice = heaterChoice(sizing.heaterWatts);
    const always = species.water?.heater === 'required';
    add({
      // Eau fraîche ou tempérée : un appoint, seulement si la pièce est plus froide que la plage visée.
      code: always ? 'heater' : 'room_heater',
      group: 'heat',
      required: always,
      count: choice.count,
      quantity: { min: choice.watts, max: choice.watts, unit: 'W' },
      source: firstSource(rules, 'heater_w_per_litre'),
    });
  }
  const heat = heatSource(species);
  if (heat === 'lamp') {
    const { air } = species;
    const [min, max] = air!.baskingMin !== null || air!.baskingMax !== null ? [air!.baskingMin, air!.baskingMax] : [air!.warmMin, air!.warmMax];
    add({
      code: 'heat_lamp',
      group: 'heat',
      required: true,
      quantity: { min: (min ?? max)!, max: (max ?? min)!, unit: '°C' },
      source: species.sources[0],
    });
    add({ code: 'thermostat', group: 'heat', required: true, source: firstSource(rules, 'thermostat_required') });
  } else if (heat !== null) {
    const ambient = species.catalog?.ambient;
    const min = ambient ? (ambient.min ?? ambient.max!) : species.air!.warmMin!;
    const max = ambient ? (ambient.max ?? ambient.min!) : (species.air!.warmMax ?? species.air!.warmMin!);
    add({
      code: heat === 'range' ? 'terrarium_heating' : 'room_heat',
      group: 'heat',
      required: heat === 'range',
      quantity: { min, max, unit: '°C' },
      source: ambient?.source ?? species.sources[0],
    });
    if (heat === 'range') add({ code: 'thermostat', group: 'heat', required: true, source: firstSource(rules, 'thermostat_required') });
  }

  // Lumière
  if (species.air?.uvb === 'required' || species.air?.uvb === 'recommended') {
    add({ code: 'uvb', group: 'light', required: species.air.uvb === 'required', ...(sizing.uvbLengthCm ? { quantity: sizing.uvbLengthCm } : {}), source: (sizing.uvbLengthCm ? firstSource(rules, 'uvb_coverage_fraction') : undefined) ?? species.sources[0] });
  }
  if (isAquatic(species) && species.layout !== 'pond') add({ code: 'led', group: 'light', required: species.furnishings.some((f) => f.code === 'live_plants' && f.required), source: firstSource(rules, 'lighting_hours_aquarium') });
  if (sizing.lightHours) add({ code: 'timer', group: 'light', required: true, quantity: sizing.lightHours, source: species.light?.source ?? firstSource(rules, 'lighting_hours_aquarium') });

  // Sol
  if (species.substrate.types.length > 0) {
    const bare = species.substrate.types[0] === 'bare';
    add({
      code: 'substrate',
      group: 'ground',
      required: !bare,
      details: species.substrate.types,
      ...(bare || sizing.substrateLitres === 0 ? {} : { quantity: { min: sizing.substrateLitres, max: sizing.substrateLitres, unit: 'L' as const } }),
      source: species.substrate.source ?? undefined,
    });
  }
  for (const furnishing of species.furnishings) {
    const group = FURNISHING_GROUP[furnishing.code];
    if (!group) continue;
    add({
      code: furnishing.code,
      group,
      required: furnishing.required,
      ...(furnishing.code === 'drainage_layer' && sizing.drainageLitres ? { quantity: { min: sizing.drainageLitres, max: sizing.drainageLitres, unit: 'L' as const } } : {}),
      source: furnishing.source,
    });
  }

  // De l'eau et une mangeoire : nécessaires partout, sans qu'une source ait à le dire.
  if (species.catalog && !isAquatic(species)) add({ code: species.layout === 'enclosure' && species.group !== 'reptile' ? 'drinker' : 'water_dish', group: 'decor', required: true });
  if (open) add({ code: 'feeder', group: 'decor', required: true });

  // Mesurer
  const measured = species.catalog ? (species.catalog.ambient?.source ?? null) : species.sources[0];
  if (!open || measured) add({ code: 'thermometer', group: 'monitoring', required: true, count: heat === 'lamp' ? 2 : 1, source: measured ?? undefined });
  if ((species.air?.humidityMin ?? null) !== null) {
    add({ code: 'hygrometer', group: 'monitoring', required: true, quantity: { min: species.air!.humidityMin!, max: species.air!.humidityMax ?? species.air!.humidityMin!, unit: '%' }, source: species.catalog ? undefined : species.sources[0] });
  }
  if (wet) add({ code: 'water_test', group: 'monitoring', required: true, source: firstSource(rules, 'ammonia_max', 'nitrite_max') });
  if (species.layout === 'marine') add({ code: 'refractometer', group: 'monitoring', required: true });

  // Avant l'arrivée de l'animal
  if (sizing.cyclingWeeks) add({ code: 'cycling', group: 'before', required: true, quantity: sizing.cyclingWeeks, source: firstSource(rules, 'cycling_duration_weeks') });
  if (heat !== null && !(open && heat === 'room')) add({ code: 'dry_run', group: 'before', required: true });
  add({ code: 'vet_contact', group: 'before', required: true });
  return list;
}
