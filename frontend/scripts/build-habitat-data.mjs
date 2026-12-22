#!/usr/bin/env node
/**
 * Données de l'atelier d'habitat : docs/HABITAT-SOURCES.json (citations complètes, relues) →
 * src/content/habitat/{species,rules,match}.json (valeurs et liens seulement, chargés par le navigateur).
 *
 *   node scripts/build-habitat-data.mjs          écrit les fichiers
 *   node scripts/build-habitat-data.mjs --check  échoue s'ils ne sont pas à jour (test Jest)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const SOURCE = path('../../docs/HABITAT-SOURCES.json');
const OUT = {
  species: path('../src/content/habitat/species.json'),
  rules: path('../src/content/habitat/rules.json'),
  // Correspondance nom scientifique → espèce de l'atelier, seule chargée par les fiches et les animaux.
  match: path('../src/content/habitat/match.json'),
};

const GROUPS = {
  betta: 'fish', neon: 'fish', guppy: 'fish', corydoras: 'fish', goldfish: 'fish', zebrafish: 'fish', angelfish: 'fish', platy: 'fish',
  dwarfgourami: 'fish', clownfish: 'fish', shrimp: 'invertebrate', axolotl: 'amphibian', muskturtle: 'reptile', leopard: 'reptile',
  bearded: 'reptile', corn: 'reptile', python: 'reptile', hognose: 'reptile', crested: 'reptile', chameleon: 'reptile', daygecko: 'reptile',
  dartfrog: 'amphibian', treefrog: 'amphibian', tarantula: 'invertebrate', stickinsect: 'invertebrate', mantis: 'invertebrate', hamster: 'mammal',
};

const list = (evidence) => (Array.isArray(evidence) ? evidence : evidence ? [evidence] : []).filter((e) => e?.url);
const url = (evidence) => list(evidence)[0]?.url ?? null;
const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, number(object?.[key])]));

const size = (reference) =>
  reference
    ? { ...pick(reference, ['width', 'depth', 'height', 'litres']), forCount: number(reference.forCount) ?? 1, source: url(reference.evidence) }
    : null;

function species(entry, adult) {
  const urls = [];
  const walk = (node) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') {
      if (typeof node.url === 'string' && typeof node.quote === 'string') urls.push(node.url);
      else Object.values(node).forEach(walk);
    }
  };
  walk(entry);
  const { water, air, light, social } = entry;
  return {
    id: entry.id,
    scientificName: entry.scientificName,
    synonyms: entry.synonyms ?? [],
    names: entry.names,
    group: GROUPS[entry.id],
    layout: entry.layout,
    minimum: size(entry.minimum),
    recommended: size(entry.recommended),
    extraPerAnimal: entry.extraPerAnimal ? { ...pick(entry.extraPerAnimal, ['litres', 'floorCm2']), source: url(entry.extraPerAnimal.evidence) } : null,
    social: social ? { mode: social.mode, groupMin: number(social.groupMin), source: url(social.evidence) } : null,
    water: water
      ? { ...pick(water, ['tempMin', 'tempMax', 'phMin', 'phMax', 'hardnessMinDgh', 'hardnessMaxDgh', 'salinityMin', 'salinityMax']), flow: water.flow ?? null, heater: water.heater ?? null }
      : null,
    air: air
      ? { ...pick(air, ['baskingMin', 'baskingMax', 'warmMin', 'warmMax', 'coolMin', 'coolMax', 'nightMin', 'nightMax', 'humidityMin', 'humidityMax']), uvb: air.uvb ?? null }
      : null,
    light: light ? { ...pick(light, ['hoursMin', 'hoursMax']), source: url(light.evidence) } : null,
    substrate: { types: entry.substrate?.types ?? [], avoid: entry.substrate?.avoid ?? [], depthMinCm: number(entry.substrate?.depthMinCm), source: url(entry.substrate?.evidence) },
    furnishings: (entry.furnishings ?? []).map((f) => ({ code: f.code, required: Boolean(f.required), source: url(f.evidence) })),
    cohabitation: entry.cohabitation ? { mode: entry.cohabitation.mode, source: url(entry.cohabitation.evidence) } : null,
    warnings: (entry.warnings ?? []).map((w) => ({ code: w.code, source: url(w.evidence) })),
    adultLengthCm: adult ? { min: adult.min, max: adult.max } : null,
    sources: [...new Set(urls)],
  };
}

function build() {
  const data = JSON.parse(readFileSync(SOURCE, 'utf8'));
  const adults = new Map((data.adultSizes ?? []).map((a) => [a.id, a.adultLengthCm]));
  return {
    match: data.species.map(({ id, scientificName, synonyms }) => [id, scientificName, ...(synonyms ?? [])]),
    species: data.species.map((entry) => species(entry, adults.get(entry.id))),
    rules: Object.fromEntries(
      data.rules.map((rule) => [rule.code, { code: rule.code, min: number(rule.min), max: number(rule.max), sources: [...new Set(list(rule.evidence).map((e) => e.url))] }]),
    ),
  };
}

const built = build();
let stale = false;
for (const [key, file] of Object.entries(OUT)) {
  const text = `${JSON.stringify(built[key], null, 1)}\n`;
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(file, 'utf8');
    } catch {
      /* absent : signalé ci-dessous */
    }
    if (current !== text) {
      stale = true;
      console.error(`Pas à jour : ${file}`);
    }
  } else writeFileSync(file, text);
}
if (stale) process.exit(1);
if (!process.argv.includes('--check')) console.log(`${built.species.length} espèces, ${Object.keys(built.rules).length} règles`);
