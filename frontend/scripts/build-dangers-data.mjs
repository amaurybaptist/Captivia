#!/usr/bin/env node
/**
 * « Est-ce dangereux pour lui ? » : docs/DANGERS-SOURCES.json (citations complètes, relues) →
 * src/content/dangers/{items,emergency}.json (noms, niveaux et liens seulement, chargés par la page).
 *
 *   node scripts/build-dangers-data.mjs                   écrit les fichiers publiés
 *   node scripts/build-dangers-data.mjs --check           échoue s'ils ne sont pas à jour (test Jest)
 *   node scripts/build-dangers-data.mjs --import <dossier> relit toxic-foods.json, toxic-plants.json et
 *                                                          emergency.json, puis écrit la source et les fichiers
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const SOURCE = path('../../docs/DANGERS-SOURCES.json');
const OUT = {
  items: path('../src/content/dangers/items.json'),
  emergency: path('../src/content/dangers/emergency.json'),
};

const LOCALES = ['fr', 'en', 'es', 'de', 'it', 'pt'];
const GROUPS = ['dog', 'cat', 'rabbit', 'rodent', 'ferret', 'horse', 'bird', 'reptile', 'amphibian', 'fish', 'invertebrate'];
/** Du plus grave au moins grave : en cas de fiches jumelles, le niveau le plus grave l'emporte. */
const LEVELS = ['dangerous', 'caution', 'safe_small', 'safe'];
const KINDS = ['food', 'plant', 'medicine', 'household', 'other'];
const SIGNS = [
  'vomiting', 'diarrhoea', 'seizures', 'tremors', 'ataxia', 'lethargy', 'loss_of_appetite', 'breathing_difficulty', 'weakness', 'depression',
  'drooling', 'hyperthermia', 'abdominal_pain', 'thirst', 'kidney_failure', 'fast_heart_rate', 'blockage', 'bleeding', 'abnormal_heart_rhythm',
  'sudden_death', 'low_blood_sugar', 'liver_failure', 'anaemia', 'bloating', 'burns', 'oral_irritation', 'skin_irritation',
  'swallowing_difficulty', 'dilated_pupils',
];

/**
 * Même sujet décrit dans les deux fichiers : une seule fiche publiée. Deux niveaux différents pour le
 * même animal, sur deux lignes voisines, laisseraient choisir le plus rassurant.
 */
const TWINS = { rhubarb: 'rhubarb', cannabis: 'cannabis', tomato_green_and_plant: 'tomato-plant' };

const DAILY_0830 = [{ days: [1, 2, 3, 4, 5, 6, 7], from: '08:30', to: '24:00' }];
const BE_ANIMALS = [{ days: [1, 2, 3, 4, 5], from: '08:00', to: '16:00' }, { days: [6, 7], from: '10:00', to: '16:00' }];
/** Horaires tels qu'écrits dans la source → clé de texte et créneaux. Un horaire inconnu arrête le script. */
const HOURS = new Map([
  ['7j/7, 8h30–minuit', { hours: 'daily0830', open: DAILY_0830 }],
  ['Animaux : lun.–ven. 8h–16h ; week-ends et jours fériés 10h–16h', { hours: 'weekdays8to16', open: BE_ANIMALS }],
  ['24/7', { hours: 'always', open: 'always' }],
  [null, { hours: 'unknown', open: null }],
]);
const SERVICES = {
  '+33240687740': 'capae', '+33478871040': 'cnitv', '+3270245245': 'antipoisons-be', '+35280025500': 'antipoisons-lu',
  '+41442515151': 'toxinfo', '+498919240': 'muenchen', '+4922819240': 'bonn', '+34915620420': 'sit', '+390266101029': 'milano',
  '+441202509000': 'animalpoisonline', '+18884264435': 'aspca', '+18557647661': 'petpoison',
};
/** Numéro vétérinaire d'urgence cité par la preuve elle-même (`vetOnCall`), sans centre antipoison dans le pays. */
const VET_PHONES = { AT: { name: 'Vetmeduni Wien', dial: '+431250775555', display: '+43 1 25077-5555' } };
const TIME_ZONES = { FR: 'Europe/Paris', BE: 'Europe/Brussels' };

const fail = (message) => {
  throw new Error(`Dangers : ${message}`);
};
const plain = (value) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const httpsUrl = (value, where) => (typeof value === 'string' && /^https:\/\/[^\s]+$/.test(value) ? value : fail(`lien https manquant (${where})`));

function buildItems({ foods, plants }) {
  const sources = [];
  const sourceIndex = (evidence, where) => {
    if (!evidence?.quote?.trim()) fail(`citation manquante (${where})`);
    const url = httpsUrl(evidence.url, where);
    const known = sources.indexOf(url);
    return known >= 0 ? known : sources.push(url) - 1;
  };
  const slug = (id) => id.replace(/_/g, '-');

  const publish = (entry, id) => {
    if (!KINDS.includes(entry.kind)) fail(`rubrique inconnue ${entry.kind} (${entry.id})`);
    const names = Object.fromEntries(LOCALES.map((l) => [l, entry.names?.[l]?.trim().replaceAll("'", '’') || fail(`nom ${l} manquant (${entry.id})`)]));
    if (entry.kind === 'plant' && !entry.scientificName?.trim()) fail(`nom latin manquant (${entry.id})`);
    const aliases = Object.fromEntries(
      LOCALES.map((l) => {
        const seen = new Set([plain(names[l])]);
        return [l, (entry.aliases?.[l] ?? []).map((a) => a.trim()).filter((a) => a && !seen.has(plain(a)) && seen.add(plain(a)))];
      }),
    );
    const levels = {};
    for (const { group, level, evidence } of entry.species) {
      if (!GROUPS.includes(group)) fail(`groupe inconnu ${group} (${entry.id})`);
      if (!LEVELS.includes(level)) fail(`niveau inconnu ${level} (${entry.id})`);
      if (levels[group]) fail(`groupe ${group} en double (${entry.id})`);
      levels[group] = [level, sourceIndex(evidence, `${entry.id}/${group}`)];
    }
    if (Object.keys(levels).length === 0) fail(`aucun niveau sourcé (${entry.id})`);
    const signs = entry.signs ?? [];
    for (const sign of signs) if (!SIGNS.includes(sign)) fail(`signe inconnu ${sign} (${entry.id})`);
    return {
      id,
      kinds: [entry.kind],
      ...(entry.scientificName ? { latin: entry.scientificName.trim() } : {}),
      names,
      aliases,
      levels,
      signs,
      signsSources: signs.length > 0 ? [sourceIndex(entry.signsEvidence, `${entry.id}/signes`)] : [],
      ...(entry.delay ? { delaySource: sourceIndex(entry.delay.evidence, `${entry.id}/délai`) } : {}),
    };
  };

  const twins = new Map(Object.entries(TWINS).map(([food, plant]) => [plant, food]));
  const items = foods.map((entry) => publish(entry, slug(entry.id)));
  for (const entry of plants) {
    const food = twins.get(entry.id);
    if (!food) {
      const id = slug(entry.id);
      items.push(publish(entry, items.some((item) => item.id === id) ? `${id}-plant` : id));
      continue;
    }
    const plant = publish(entry, slug(food));
    const target = items.find((item) => item.id === slug(food)) ?? fail(`fiche jumelle absente (${food})`);
    target.kinds.push(...plant.kinds);
    target.latin = plant.latin;
    for (const l of LOCALES) {
      const seen = new Set([target.names[l], ...target.aliases[l]].map(plain));
      target.aliases[l].push(...[plant.names[l], ...plant.aliases[l]].filter((a) => !seen.has(plain(a)) && seen.add(plain(a))));
    }
    for (const [group, value] of Object.entries(plant.levels)) {
      const current = target.levels[group];
      if (!current || LEVELS.indexOf(value[0]) < LEVELS.indexOf(current[0])) target.levels[group] = value;
    }
    target.signs = [...new Set([...target.signs, ...plant.signs])];
    target.signsSources = [...new Set([...target.signsSources, ...plant.signsSources])];
  }
  for (const item of items) {
    item.levels = Object.fromEntries(GROUPS.filter((g) => item.levels[g]).map((g) => [g, item.levels[g]]));
    item.signs = SIGNS.filter((s) => item.signs.includes(s));
  }
  const ids = items.map((item) => item.id);
  if (new Set(ids).size !== ids.length) fail(`identifiant en double : ${ids.find((id, i) => ids.indexOf(id) !== i)}`);
  return { sources, items };
}

function vetPhone(entry) {
  const phone = VET_PHONES[entry.country];
  if (!entry.vetOnCall.evidence?.quote.includes(phone.display)) fail(`numéro vétérinaire absent de la preuve (${entry.country})`);
  return phone;
}

function buildEmergency({ emergency }) {
  return emergency.map((entry) => ({
    country: entry.country,
    ...(TIME_ZONES[entry.country] ? { timeZone: TIME_ZONES[entry.country] } : {}),
    // Un centre réservé aux professionnels n'est jamais donné à un propriétaire.
    services: entry.services
      .filter((service) => service.audience !== 'vets_only')
      .map((service) => {
        if (!HOURS.has(service.hours)) fail(`horaire inconnu « ${service.hours} » (${service.name})`);
        const { hours, open } = HOURS.get(service.hours);
        if (open && open !== 'always' && !TIME_ZONES[entry.country]) fail(`fuseau horaire manquant (${entry.country})`);
        if (!/^\+\d{8,15}$/.test(service.phone)) fail(`numéro invalide (${service.name})`);
        if (![null, 'free', 'consultation_fee'].includes(service.cost)) fail(`coût inconnu (${service.name})`);
        return {
          id: SERVICES[service.phone] ?? fail(`service inconnu ${service.phone}`),
          name: service.name.split(/ – | \(|, /)[0],
          dial: service.phoneLocal ?? service.phone,
          display: service.phoneLocal ?? service.phoneDisplay,
          hours,
          open,
          cost: service.cost ?? 'unknown',
          animalsOnly: service.scope === 'animals',
          vetFirst: service.audience === 'vets_first',
          url: httpsUrl(service.url, service.name),
        };
      }),
    vetUrl: httpsUrl(entry.vetOnCall.url, `${entry.country}/vétérinaire`),
    ...(VET_PHONES[entry.country] ? { vetPhone: vetPhone(entry) } : {}),
  }));
}

const args = process.argv.slice(2);
const importAt = args.indexOf('--import');
if (importAt >= 0) {
  const folder = args[importAt + 1] ?? fail('dossier manquant après --import');
  const read = (name) => JSON.parse(readFileSync(join(folder, name), 'utf8'));
  const data = { foods: read('toxic-foods.json'), plants: read('toxic-plants.json'), emergency: read('emergency.json') };
  writeFileSync(SOURCE, JSON.stringify(data, null, 1) + '\n');
}

const data = JSON.parse(readFileSync(SOURCE, 'utf8'));
const built = { items: buildItems(data), emergency: buildEmergency(data) };
// Une fiche par ligne : le fichier reste compact et un changement se lit dans le diff.
const lines = (list) => `[\n${list.map((entry) => JSON.stringify(entry)).join(',\n')}\n]`;
const content = {
  items: `{"sources":${lines(built.items.sources)},\n"items":${lines(built.items.items)}}\n`,
  emergency: `${lines(built.emergency)}\n`,
};

if (args.includes('--check')) {
  const stale = Object.keys(OUT).filter((key) => {
    try {
      return readFileSync(OUT[key], 'utf8') !== content[key];
    } catch {
      return true;
    }
  });
  if (stale.length > 0) {
    console.error(`Fichiers à régénérer (node scripts/build-dangers-data.mjs) : ${stale.join(', ')}`);
    process.exit(1);
  }
} else {
  for (const key of Object.keys(OUT)) {
    mkdirSync(dirname(OUT[key]), { recursive: true });
    writeFileSync(OUT[key], content[key]);
  }
  console.log(`${built.items.items.length} fiches, ${built.items.sources.length} sources, ${built.emergency.length} pays.`);
}
