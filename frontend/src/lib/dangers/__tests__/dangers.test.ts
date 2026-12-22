import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DANGER_ITEMS, DANGER_LEVELS, DANGER_LOCALES, DANGER_SOURCES, EMERGENCY, breakdown, levelFor, worstLevel } from '../data';
import { DANGER_GROUPS, dangerGroupOf, dangersPath, isDangerGroup, parseGroups } from '../groups';
import { emergencyCountry, guessCountry, isOpen, localTime } from '../emergency';
import { buildIndex, normalizeText, searchDangers } from '../search';

const frontend = join(__dirname, '../../../..');
const source = JSON.parse(readFileSync(join(frontend, '../docs/DANGERS-SOURCES.json'), 'utf8'));
const byId = (id: string) => DANGER_ITEMS.find((item) => item.id === id)!;

describe('données publiées', () => {
  it('correspondent à docs/DANGERS-SOURCES.json', () => {
    expect(() => execFileSync(process.execPath, [join(frontend, 'scripts/build-dangers-data.mjs'), '--check'], { stdio: 'pipe' })).not.toThrow();
  });

  it('gardent chaque fiche, chaque niveau sourcé et des identifiants uniques', () => {
    const ids = DANGER_ITEMS.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(source.foods.length + source.plants.length - 3);
    for (const item of DANGER_ITEMS) {
      expect(Object.keys(item.levels).length).toBeGreaterThan(0);
      for (const [level, at] of Object.values(item.levels)) {
        expect(DANGER_LEVELS).toContain(level);
        expect(DANGER_SOURCES[at]).toMatch(/^https:\/\//);
      }
      if (item.signs.length > 0) expect(item.signsSources.length).toBeGreaterThan(0);
      for (const locale of DANGER_LOCALES) expect(item.names[locale]).toBeTruthy();
      if (item.kinds.includes('plant')) expect(item.latin).toBeTruthy();
    }
  });

  it('retiennent le niveau le plus grave quand deux fiches parlent de la même chose', () => {
    // La source « aliments » dit dangereux pour le chien, la source « plantes » dit prudence.
    expect(byId('tomato-green-and-plant').kinds).toEqual(['food', 'plant']);
    expect(levelFor(byId('tomato-green-and-plant'), 'dog')).toBe('dangerous');
    expect(levelFor(byId('tomato-green-and-plant'), 'bird')).toBe('caution');
    expect(levelFor(byId('rhubarb'), 'reptile')).toBe('dangerous');
  });

  it('ne présentent jamais une absence de source comme une absence de danger', () => {
    for (const item of DANGER_ITEMS) {
      expect(levelFor(item, 'amphibian')).toBe('unknown');
      expect(levelFor(item, 'other')).toBe('unknown');
      for (const group of DANGER_GROUPS) if (!item.levels[group]) expect(levelFor(item, group)).toBe('unknown');
    }
  });

  it('classent une fiche sur l’animal le plus exposé, et l’inconnu avant tout niveau rassurant', () => {
    const lily = byId('lily');
    expect(worstLevel(lily, [])).toBe('dangerous');
    expect(worstLevel(lily, ['dog', 'cat'])).toBe('dangerous');
    expect(breakdown(lily, ['cat'])).toEqual([{ level: 'dangerous', groups: ['cat'] }]);
    const parlorPalm = DANGER_ITEMS.find((item) => item.levels.dog?.[0] === 'safe' && !item.levels.fish)!;
    expect(worstLevel(parlorPalm, ['dog'])).toBe('safe');
    expect(worstLevel(parlorPalm, ['dog', 'fish'])).toBe('unknown');
    expect(breakdown(parlorPalm, ['dog', 'fish'])).toEqual([{ level: 'unknown', groups: ['fish'] }, { level: 'safe', groups: ['dog'] }]);
  });
});

describe('recherche', () => {
  const fr = buildIndex(DANGER_ITEMS, 'fr');
  const top = (query: string, index = fr) => searchDangers(index, query).matches[0]?.item.id;

  it.each([
    ['chocolat', 'chocolate'],
    ['CHOCOLATS', 'chocolate'],
    ['oignon', 'onion-garlic'],
    ['oignons', 'onion-garlic'],
    ['ail', 'onion-garlic'],
    ['œuf', 'cooked-egg'],
    ['oeufs', 'cooked-egg'],
    ['ibuprofene', 'ibuprofen'],
    ['muguet', 'lily-of-the-valley'],
    // Les deux orthographes françaises : la plante est mortelle pour le chat.
    ['lys', 'lily'],
    ['lis', 'lily'],
    ['Schokolade', 'chocolate'],
    ['Zwiebeln', 'onion-garlic'],
    ['grapes', 'grape-raisin'],
    ['uvas', 'grape-raisin'],
    ['paracetamol', 'paracetamol'],
    ['lait', 'milk'],
    ['chocolate', 'chocolate'],
  ])('« %s » trouve la bonne fiche', (query, id) => {
    expect(top(query)).toBe(id);
    expect(searchDangers(fr, query).approximate).toBe(false);
  });

  it('retrouve la fiche dans chaque langue de la page', () => {
    for (const locale of DANGER_LOCALES) {
      const index = buildIndex(DANGER_ITEMS, locale);
      const missed = DANGER_ITEMS.filter((item) => !searchDangers(index, item.names[locale]).matches.slice(0, 3).some((match) => match.item.id === item.id));
      expect(missed.map((item) => item.names[locale])).toEqual([]);
    }
  });

  it('propose une correction, sans la donner pour une réponse', () => {
    const results = searchDangers(fr, 'chocolta');
    expect(results.approximate).toBe(true);
    expect(results.matches[0].item.id).toBe('chocolate');
  });

  it('ne trouve rien pour un mot absent, et le dit', () => {
    expect(searchDangers(fr, 'zzzzqqq').matches).toEqual([]);
    expect(searchDangers(fr, 'a').matches).toEqual([]);
  });

  it('ne rapproche pas un mot d’un autre mot étranger qui commence pareil', () => {
    // « Rizinus » (ricin, dangereux) et « bananas » ne sont ni le riz ni l'ananas.
    expect(searchDangers(fr, 'riz').matches.map((match) => match.item.id)).not.toContain('castor-bean');
    expect(searchDangers(fr, 'ananas').matches.map((match) => match.item.id)).not.toContain('banana');
  });

  it('place la plante la plus grave en tête quand deux portent le même nom', () => {
    for (const items of [DANGER_ITEMS, [...DANGER_ITEMS].reverse()]) {
      const ids = searchDangers(buildIndex(items, 'es'), 'lirio').matches.map((match) => match.item.id);
      expect(ids[0]).toBe('lily');
      expect(ids).toContain('iris');
    }
  });

  it('dit par quel synonyme la fiche a été trouvée', () => {
    const match = searchDangers(fr, 'Schokolade').matches[0];
    expect(match.via && normalizeText(match.via)).toContain('schokolade');
    expect(searchDangers(fr, 'chocolat').matches[0].via).toBeUndefined();
  });
});

describe('groupe d’un animal', () => {
  it.each([
    [{ profile: { scientificName: 'Canis familiaris', category: 'mammifère' } }, 'dog'],
    [{ canonicalName: 'Canis lupus familiaris', class: 'Mammalia' }, 'dog'],
    [{ profile: { scientificName: 'Felis catus' } }, 'cat'],
    [{ profile: { scientificName: 'Mesocricetus auratus', category: 'mammifère' } }, 'rodent'],
    [{ profile: { scientificName: 'Pteromyidae', category: 'mammifère', subcategory: 'Rongeur-Sciuridé' } }, 'rodent'],
    [{ profile: { scientificName: 'Mustela putorius furo' } }, 'ferret'],
    [{ canonicalName: 'Boa constrictor', class: 'Squamata' }, 'reptile'],
    [{ canonicalName: 'Chrysemys picta', class: 'Testudines' }, 'reptile'],
    [{ profile: { scientificName: 'Alabio Duck', category: 'oiseau' } }, 'bird'],
    [{ canonicalName: 'Neocaridina davidi', class: 'Malacostraca' }, 'invertebrate'],
    [{ profile: { scientificName: 'Betta splendens', category: 'poisson' } }, 'fish'],
    [{ profile: { scientificName: 'Ambystoma mexicanum', category: 'amphibien' } }, 'amphibian'],
    // Un âne ou une chèvre n'est pas un cheval : rien n'est sourcé pour eux.
    [{ profile: { scientificName: 'Equus asinus', category: 'mammifère' } }, 'other'],
    [{ profile: { scientificName: 'Capra hircus', category: 'mammifère' } }, 'other'],
    [{}, null],
    [null, null],
  ])('%j → %s', (species, group) => {
    expect(dangerGroupOf(species)).toBe(group);
  });

  it('forme une adresse partageable stable', () => {
    expect(dangersPath()).toBe('/dangers');
    expect(dangersPath('cat')).toBe('/dangers?groupe=cat');
    expect(dangersPath('cat', 'chocolate')).toBe('/dangers?q=chocolate&groupe=cat');
    expect(dangersPath(['dog', 'cat'])).toBe('/dangers?groupe=dog,cat');
    expect(dangersPath(null, 'thé vert')).toBe('/dangers?q=th%C3%A9%20vert');
    expect(parseGroups('dog,dragon,cat,dog')).toEqual(['dog', 'cat']);
    expect(parseGroups(null)).toEqual([]);
    expect(isDangerGroup('cat')).toBe(true);
    expect(isDangerGroup('dragon')).toBe(false);
  });
});

describe('numéro d’urgence', () => {
  it('ne donne jamais un centre réservé aux professionnels', () => {
    expect(emergencyCountry('NL')!.services).toEqual([]);
    const shown = JSON.stringify(EMERGENCY);
    for (const country of source.emergency) for (const service of country.services) if (service.audience === 'vets_only') expect(shown).not.toContain(service.phone);
  });

  it('choisit le pays d’après le fuseau, puis la langue du navigateur, puis celle de la page', () => {
    expect(guessCountry('fr', ['fr-FR'], 'Europe/Brussels')).toBe('BE');
    expect(guessCountry('fr', ['en-US'], 'Europe/Paris')).toBe('FR');
    expect(guessCountry('en', ['en-GB'], 'America/Indiana/Knox')).toBe('US');
    expect(guessCountry('fr', ['fr-FR'], 'Asia/Tokyo')).toBe('OTHER');
    expect(guessCountry('fr', ['fr-CH', 'fr'], 'UTC')).toBe('CH');
    expect(guessCountry('de', ['de'], undefined)).toBe('DE');
    expect(guessCountry('en', ['en'], undefined)).toBe('OTHER');
  });

  it('sait si le centre répond, à l’heure du centre', () => {
    const fr = emergencyCountry('FR')!;
    // 22 h 30 UTC en hiver = 23 h 30 à Paris ; 23 h 30 UTC = 0 h 30.
    expect(isOpen(fr.services[0], new Date('2026-12-22T22:30:00Z'), fr.timeZone)).toBe(true);
    expect(isOpen(fr.services[0], new Date('2026-12-22T23:30:00Z'), fr.timeZone)).toBe(false);
    expect(isOpen(fr.services[0], new Date('2026-12-22T07:29:00Z'), fr.timeZone)).toBe(false);
    expect(isOpen(fr.services[0], new Date('2026-12-22T07:30:00Z'), fr.timeZone)).toBe(true);
    const be = emergencyCountry('BE')!;
    // Samedi 26 décembre 2026, 9 h puis 10 h à Bruxelles.
    expect(isOpen(be.services[0], new Date('2026-12-26T08:00:00Z'), be.timeZone)).toBe(false);
    expect(isOpen(be.services[0], new Date('2026-12-26T09:00:00Z'), be.timeZone)).toBe(true);
    expect(isOpen(emergencyCountry('LU')!.services[0], new Date(), undefined)).toBeNull();
    expect(isOpen(emergencyCountry('CH')!.services[0], new Date(), undefined)).toBe(true);
    expect(localTime(new Date('2026-12-27T12:00:00Z'), 'Europe/Paris')).toEqual({ day: 7, minute: 780 });
  });
});
