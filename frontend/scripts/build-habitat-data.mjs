#!/usr/bin/env node
/**
 * Données de l'atelier d'habitat : docs/HABITAT-SOURCES.json (citations complètes, relues) →
 * src/content/habitat/{species,rules,match,readings}.json (valeurs et liens seulement, chargés par le navigateur).
 * docs/HABITAT-CATALOGUE.json (les autres espèces du catalogue, mêmes règles) → catalog.json et catalog-match.json.
 * docs/HABITAT-JEU.json (erreurs que le jeu peut mettre en scène, chacune adossée à une citation) → game.json.
 *
 *   node scripts/build-habitat-data.mjs          écrit les fichiers
 *   node scripts/build-habitat-data.mjs --check  échoue s'ils ne sont pas à jour (test Jest)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const SOURCE = path('../../docs/HABITAT-SOURCES.json');
const GAME_SOURCE = path('../../docs/HABITAT-JEU.json');
const CATALOGUE_SOURCE = path('../../docs/HABITAT-CATALOGUE.json');
const OUT = {
  species: path('../src/content/habitat/species.json'),
  rules: path('../src/content/habitat/rules.json'),
  // Correspondance nom scientifique → espèce de l'atelier, seule chargée par les fiches et les animaux.
  match: path('../src/content/habitat/match.json'),
  // Plages comparées aux relevés d'habitat, chacune avec la page qui écrit ses chiffres.
  readings: path('../src/content/habitat/readings.json'),
  // Jeu « Qu'est-ce qui cloche ? » : erreurs prouvées par espèce.
  game: path('../src/content/habitat/game.json'),
  // Espèces sans guide détaillé, sous forme compacte : dépliées par `lib/habitat/studio/catalog.ts`.
  catalog: path('../src/content/habitat/catalog.json'),
  catalogMatch: path('../src/content/habitat/catalog-match.json'),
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

/** Le nombre est écrit dans la citation : « 7 », « 7.0 », mais pas « 17 » ni « 7.5 ». */
const states = (quote, value) => new RegExp(`(?<![\\d.])${String(value).replace('.', '\\.')}(?:\\.?0+)?(?!\\d|\\.\\d)`).test(quote);

/** Ajoute en °C les valeurs d'une citation qui n'est écrite qu'en °F (« 70–75°F » → « 21–24 »). */
const celsius = (quote) =>
  /°\s?C/.test(quote) ? quote : `${quote} ${[...quote.matchAll(/(\d+)(?:\s?[-–]\s?(\d+))?\s?°\s?F/g)].flatMap(([, ...f]) => f.filter(Boolean).map((v) => Math.round(((v - 32) * 5) / 9))).join(' ')}`;

/**
 * Plage et pages qui la publient : une seule quand une même page écrit les deux bornes, sinon une par
 * borne. `prefer` départage les citations qui parlent d'autre chose avec les mêmes nombres.
 */
function range(section, min, max, { unit, prefer = /./ } = {}) {
  let [low, high] = [number(min), number(max)];
  if (low === null && high === null) return null;
  // Une valeur unique est un plafond (« 29 °C maximum »), pas une plage d'un seul degré.
  if (low === high) low = null;
  const quotes = list(section.evidence)
    .map((e) => ({ url: e.url, text: celsius(/°F$/.test(e.converted ?? '') ? `${e.quote} ${e.converted}` : e.quote) }))
    .filter(({ text }) => unit.test(text));
  const best = (test) => (quotes.find(({ text }) => prefer.test(text) && test(text)) ?? quotes.find(({ text }) => test(text)))?.url;
  const bounds = [low, high].filter((v) => v !== null);
  const both = best((text) => bounds.every((v) => states(text, v)));
  const sources = both ? [both] : bounds.map((v) => best((text) => states(text, v)));
  if (sources.some((s) => !s)) throw new Error(`plage ${low}–${high} sans citation qui l'écrive`);
  return { min: low, max: high, sources: [...new Set(sources)] };
}

const HUMIDITY = /humid|misting|mist|percent|%/i;
const TEMPERATURE = /°|º|\bo C\b|\d ?C\b|\d[-–]\d/;

/** Plafond écrit dans la fiche de l'espèce : « Nitrate: Not to exceed 40 mg per litre », « Ammonia: Zero mg ». */
function ceiling(section, label) {
  for (const { quote, url: source } of list(section.evidence)) {
    const found = new RegExp(`${label}: (?:(Zero)|Not to exceed (\\d+)) mg per litre`).exec(quote);
    if (found) return { min: null, max: found[1] ? 0 : Number(found[2]), sources: [source] };
  }
  return null;
}

/**
 * Bornes élargies : deux publications citées ne donnent pas la même plage. Un relevé que l'une d'elles
 * admet n'est pas signalé hors plage (28 °C au point chaud du gecko léopard : la RSPCA l'écrit).
 */
const ALSO_PUBLISHED = {
  muskturtle: { temperature: [22, 26] },
  leopard: { basking: [28, 36] },
  bearded: { basking: [38, 45] },
  corn: { basking: [28, 32], cool: [20, 27] },
  python: { cool: [22, 27] },
  hognose: { basking: [28, 35] },
};
/** La même page donne une plage recommandée, plus étroite que ce qu'elle admet : c'est elle, l'idéal. */
const RECOMMENDED = { axolotl: { temperature: [17, 18] }, crested: { humidity: [40, 50] } };
/** Citations qui parlent du groupe entier (« many praying mantids », « tarantulas »). */
const BROAD = { mantis: ['warm'], tarantula: ['warm', 'humidity'] };
/** Limites que la source dit supportées, autour de la plage qu'elle recommande. */
const TOLERATED = { goldfish: { temperature: [4, 25] }, shrimp: { temperature: [17, 27] }, stickinsect: { warm: [18, 26] }, axolotl: { temperature: [14, 22] }, crested: { humidity: [40, 80] } };

/** Humidité publiée en deux temps : « 40-50% during the day, and 80-100% at night ». */
function humidityByDay(air) {
  for (const { quote, url: source } of list(air.evidence)) {
    const found = /(\d+)-(\d+)% during the day, and (\d+)-(\d+)% at night/.exec(quote);
    if (!found) continue;
    const [dayMin, dayMax, nightMin, nightMax] = found.slice(1).map(Number);
    return { humidity: { min: dayMin, max: dayMax, sources: [source] }, humidityNight: { min: nightMin, max: nightMax, sources: [source] } };
  }
  return null;
}

/** Plages d'une espèce, par mesure d'un relevé. */
function readingNeeds({ id, water, air }) {
  const wider = (key, min, max) => ALSO_PUBLISHED[id]?.[key] ?? RECOMMENDED[id]?.[key] ?? [min, max];
  const broad = (key) => (BROAD[id]?.includes(key) ? { broad: true } : {});
  const tolerated = (section, key, unit = TEMPERATURE) => {
    const bounds = TOLERATED[id]?.[key];
    return bounds ? { tolerated: range(section, ...bounds, { unit }) } : {};
  };
  // « Nighttime temperature: 13-18°C » est une plage ; « may drop to 18°C » n'est qu'un plancher.
  const nightMax = list(air?.evidence).some(({ quote }) => /Nighttime temperature: /.test(quote)) ? air.nightMax : null;
  try {
    return {
      ...(water && {
        water: {
          temperature: { ...range(water, ...wider('temperature', water.tempMin, water.tempMax), { unit: TEMPERATURE }), ...tolerated(water, 'temperature') },
          ph: range(water, water.phMin, water.phMax, { unit: /pH|range/ }),
          gh: range(water, water.hardnessMinDgh, water.hardnessMaxDgh, { unit: /hardness|dGH|dH/i }),
          salinity: range(water, water.salinityMin, water.salinityMax, { unit: /salinity/i }),
          ammonia: ceiling(water, 'Ammonia'),
          nitrite: ceiling(water, 'Nitrite'),
          nitrate: ceiling(water, 'Nitrate'),
        },
      }),
      ...(air && {
        air: {
          basking: range(air, ...wider('basking', air.baskingMin, air.baskingMax), { unit: TEMPERATURE, prefer: air.baskingMin === air.baskingMax ? /maximum/i : /bask|warm hide/i }),
          cool: range(air, ...wider('cool', air.coolMin, air.coolMax), { unit: TEMPERATURE, prefer: /cool|general/i }),
          warm: air.warmMin == null ? null : { ...range(air, air.warmMin, air.warmMax, { unit: TEMPERATURE }), ...tolerated(air, 'warm'), ...broad('warm') },
          night: range(air, air.nightMin, nightMax, { unit: TEMPERATURE, prefer: /night/i }),
          humidity: air.humidityMin == null && air.humidityMax == null ? null : { ...range(air, ...wider('humidity', air.humidityMin, air.humidityMax), { unit: HUMIDITY }), ...tolerated(air, 'humidity', HUMIDITY), ...broad('humidity') },
          ...humidityByDay(air),
        },
      }),
    };
  } catch (error) {
    throw new Error(`${id} : ${error.message}`);
  }
}

function readings(data) {
  const rule = (code) => {
    const { min, max, evidence } = data.rules.find((r) => r.code === code);
    // Une page par borne écrite : la règle réunit plusieurs publications.
    const bounds = [number(min), number(max)].filter((v) => v !== null);
    const sources = bounds.map((v) => list(evidence).find((e) => states(e.quote, v))?.url).filter(Boolean);
    return { min: number(min) || null, max: number(max), sources: [...new Set(sources)] };
  };
  const weekly = data.rules.find((r) => r.code === 'water_change_percent_week');
  return {
    species: Object.fromEntries(
      data.species.filter(({ id }) => GROUPS[id] !== 'mammal').map((entry) => [entry.id, { group: GROUPS[entry.id], layout: entry.layout, ...readingNeeds(entry) }]),
    ),
    rules: {
      ammonia: rule('ammonia_max'),
      nitrite: rule('nitrite_max'),
      nitrateFreshwater: rule('nitrate_max'),
      nitrateMarine: rule('nitrate_max_marine_fish_only'),
      waterChangeFreshwater: rule('water_change_percent_week'),
      waterChangeMarine: rule('water_change_percent_week_marine'),
      // Ammoniac ou nitrites détectés en eau douce : consigne de la RSPCA, citée dans la même règle.
      halfWaterDaily: { min: null, max: null, sources: [list(weekly.evidence).find((e) => /change half of the water every day/.test(e.quote)).url] },
    },
  };
}

/** Citations d'une espèce : `[{ quote, url }]`, espaces normalisés. */
function quotesOf(node, found = []) {
  if (Array.isArray(node)) node.forEach((child) => quotesOf(child, found));
  else if (node && typeof node === 'object') {
    if (typeof node.url === 'string' && typeof node.quote === 'string') found.push({ quote: flat(node.quote), url: node.url });
    else Object.values(node).forEach((child) => quotesOf(child, found));
  }
  return found;
}
const flat = (text) => text.replace(/\s+/g, ' ').trim();

/** Une erreur ou un conseil du jeu sans citation retrouvée dans HABITAT-SOURCES.json arrête la construction. */
function game(species) {
  const planned = JSON.parse(readFileSync(GAME_SOURCE, 'utf8'));
  const known = new Map(species.map((entry) => [entry.id, entry]));
  const entryOf = (id) => {
    if (!known.has(id)) throw new Error(`HABITAT-JEU.json : espèce inconnue « ${id} »`);
    return known.get(id);
  };
  const each = (section, turn) => Object.fromEntries(Object.entries(planned[section]).map(([id, lines]) => [id, lines.map((entry) => turn(id, entry))]));
  const sourceOf = (id, { text, quote }) => {
    const entry = entryOf(id);
    const [kind, code] = text.split('.');
    const warning = kind === 'warnings' ? (entry.warnings ?? []).find((w) => w.code === code) : undefined;
    if (kind === 'warnings' && !warning) throw new Error(`HABITAT-JEU.json : ${id}, avertissement inconnu « ${code} »`);
    const source = quote ? quotesOf(entry).find((q) => q.quote.includes(flat(quote)))?.url : url(warning?.evidence);
    if (!source) throw new Error(`HABITAT-JEU.json : ${id}, citation introuvable : « ${quote ?? text} »`);
    return source;
  };
  Object.keys(planned.right).forEach(entryOf);
  return {
    proofs: each('species', (id, { fault, text, quote, types, atLeast, males }) => ({
      fault,
      text,
      source: sourceOf(id, { text, quote }),
      ...(types ? { types } : {}),
      ...(atLeast ? { atLeast } : {}),
      ...(males ? { males } : {}),
    })),
    advice: each('advice', (id, { topic, text, quote }) => ({ topic, text, source: sourceOf(id, { text, quote }) })),
    right: planned.right,
  };
}

/**
 * Catalogue : une valeur sans phrase citée arrête la construction.
 * Les adresses sont mises en commun : beaucoup d'espèces partagent la même page.
 */
function catalog(detailed) {
  const { species: entries } = JSON.parse(readFileSync(CATALOGUE_SOURCE, 'utf8'));
  const urls = [];
  const taken = new Set(detailed.flatMap(({ id, scientificName, synonyms }) => [id, scientificName, ...(synonyms ?? [])]));
  const page = (id, evidence) => {
    if (!evidence?.quote?.trim() || !/^https?:\/\//.test(evidence.url ?? '')) throw new Error(`HABITAT-CATALOGUE.json : ${id}, valeur sans citation`);
    if (!urls.includes(evidence.url)) urls.push(evidence.url);
    return urls.indexOf(evidence.url);
  };
  const bounds = (id, range) => {
    if (!range) return undefined;
    const [low, high] = [range.min, range.max];
    return [low?.value ?? null, high?.value ?? null, page(id, low ?? high)];
  };
  const measures = (id, m) =>
    [m.width, m.depth, m.height, m.litres, m.areaM2 && Math.round(m.areaM2 * 10000)].map((v) => number(v) ?? 0).concat(m.forCount, m.perAnimal ? 1 : 0, page(id, m.evidence));
  const species = entries.map((entry) => {
    const { id, minimum: m } = entry;
    if (!/^[a-z0-9_]{1,40}$/.test(id) || taken.has(id) || taken.has(entry.scientificName)) throw new Error(`HABITAT-CATALOGUE.json : « ${id} » en double ou illisible`);
    taken.add(id).add(entry.scientificName);
    return {
      id,
      sheet: entry.speciesId,
      latin: entry.scientificName,
      names: entry.names,
      group: entry.group,
      layout: entry.layout,
      length: entry.drawnLengthCm,
      ...(entry.drawnCount ? { count: entry.drawnCount } : {}),
      ...(m ? { min: measures(id, m) } : {}),
      ...(entry.recommended ? { best: measures(id, entry.recommended) } : {}),
      ...(m?.scope ? { scope: m.scope } : {}),
      ...(entry.temperature ? { temperature: bounds(id, entry.temperature) } : {}),
      ...(entry.humidity ? { humidity: bounds(id, entry.humidity) } : {}),
      ...(entry.uvb ? { uvb: [entry.uvb.need === 'required' ? 1 : 0, page(id, entry.uvb.evidence)] } : {}),
      ...(entry.substrate ? { substrate: entry.substrate } : {}),
      ...(entry.substrateDepth ? { depth: [entry.substrateDepth.cm, page(id, entry.substrateDepth.evidence)] } : {}),
      ...(entry.furnishings ? { items: entry.furnishings.map((f) => [f.code, f.required ? 1 : 0, page(id, f.evidence)]) } : {}),
      ...(entry.euInvasive ? { invasive: entry.euInvasive } : {}),
    };
  });
  return { catalog: { urls, species }, catalogMatch: species.map(({ id, latin }) => [id, latin]) };
}

function build() {
  const data = JSON.parse(readFileSync(SOURCE, 'utf8'));
  const adults = new Map((data.adultSizes ?? []).map((a) => [a.id, a.adultLengthCm]));
  return {
    ...catalog(data.species),
    game: game(data.species),
    match: data.species.map(({ id, scientificName, synonyms }) => [id, scientificName, ...(synonyms ?? [])]),
    species: data.species.map((entry) => species(entry, adults.get(entry.id))),
    rules: Object.fromEntries(
      data.rules.map((rule) => [rule.code, { code: rule.code, min: number(rule.min), max: number(rule.max), sources: [...new Set(list(rule.evidence).map((e) => e.url))] }]),
    ),
    readings: readings(data),
  };
}

const built = build();
let stale = false;
for (const [key, file] of Object.entries(OUT)) {
  // Le catalogue tient une espèce par ligne : lisible dans un diff, sans mille lignes de nombres.
  const text = key === 'catalog'
    ? `{"urls":${JSON.stringify(built.catalog.urls, null, 0)},\n"species":[\n${built.catalog.species.map((s) => JSON.stringify(s)).join(',\n')}\n]}\n`
    : key === 'catalogMatch'
      ? `[\n${built.catalogMatch.map((m) => JSON.stringify(m)).join(',\n')}\n]\n`
      : `${JSON.stringify(built[key], null, 1)}\n`;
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
if (!process.argv.includes('--check')) console.log(`${built.species.length} espèces détaillées, ${built.catalog.species.length} au catalogue, ${Object.keys(built.rules).length} règles`);
