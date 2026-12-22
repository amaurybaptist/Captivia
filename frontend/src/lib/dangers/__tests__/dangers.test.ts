import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DANGER_ITEMS, DANGER_LEVELS, DANGER_LOCALES, DANGER_SOURCES, EMERGENCY, breakdown, isDisputed, levelFor, settledDangers, signsFor, worstLevel, type DangerItem } from '../data';
import { DANGER_GROUPS, dangerGroupOf, dangersPath, isDangerGroup, parseGroups } from '../groups';
import { countryOfZone, countryToShow, emergencyCountry, guessCountry, isHoliday, isOpen, localTime } from '../emergency';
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
    expect(ids).toHaveLength(source.foods.length + source.plants.length - 5);
    for (const item of DANGER_ITEMS) {
      expect(Object.keys(item.levels).length).toBeGreaterThan(0);
      for (const [level, at] of Object.values(item.levels)) {
        expect(DANGER_LEVELS).toContain(level);
        expect(DANGER_SOURCES[at]).toMatch(/^https:\/\//);
      }
      for (const { signs, source: at } of item.signs) {
        expect(signs.length).toBeGreaterThan(0);
        expect(DANGER_SOURCES[at]).toMatch(/^https:\/\//);
      }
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

describe('ce que la source dit, et pour quel animal', () => {
  it('n’attribue l’insuffisance rénale du lis qu’au chat', () => {
    const lily = byId('lily');
    expect(signsFor(lily, ['cat'])).toEqual([{ about: 'named', groups: ['cat'], signs: expect.arrayContaining(['kidney_failure']) }]);
    expect(signsFor(lily, ['rabbit'])).toEqual([{ about: 'elsewhere', groups: ['cat'], signs: expect.any(Array) }]);
  });

  it('retire au cheval les vomissements que la source exclut, et au chien les signes du cheval', () => {
    expect(signsFor(byId('monstera'), ['horse'])[0].signs).not.toContain('vomiting');
    expect(signsFor(byId('monstera'), ['dog'])[0].signs).toContain('vomiting');
    expect(signsFor(byId('begonia'), ['dog'])).toEqual([{ about: 'named', groups: ['dog'], signs: ['vomiting', 'drooling'] }]);
    expect(signsFor(byId('begonia'), ['horse'])).toEqual([{ about: 'named', groups: ['horse'], signs: ['kidney_failure'] }]);
  });

  it('ne prête de vomissements à aucun animal qui ne vomit pas', () => {
    for (const item of DANGER_ITEMS)
      for (const { groups, signs } of item.signs) if (signs.includes('vomiting')) expect([item.id, groups.filter((group) => ['horse', 'rabbit', 'rodent'].includes(group))]).toEqual([item.id, []]);
  });

  it.each([
    ['aspirin', 'dog', 'dangerous'],
    ['raw-fish', 'cat', 'dangerous'],
    ['weedkiller', 'dog', 'dangerous'],
    ['caffeine', 'rabbit', 'dangerous'],
    ['vitamin-d', 'reptile', 'dangerous'],
    ['oak', 'dog', 'caution'],
  ] as const)('%s, %s : au moins aussi grave que ce que dit la source', (id, group, level) => {
    expect(levelFor(byId(id), group)).toBe(level);
  });

  it('un fruit et sa plante font une seule fiche, au niveau le plus prudent', () => {
    expect(byId('banana-plant')).toBeUndefined();
    expect(levelFor(byId('banana'), 'dog')).toBe('safe_small');
    expect(levelFor(byId('strawberry'), 'rabbit')).toBe('safe_small');
  });

  it('dit quand la source ne précise pas l’animal', () => {
    expect(signsFor(byId('chocolate'), ['dog'])[0].about).toBe('unspecified');
  });

  it('montre chaque désaccord entre sources, et ne le laisse jamais rassurer', () => {
    const pairs = DANGER_ITEMS.flatMap((item) => Object.keys(item.disputed ?? {}).map((group) => `${item.id}/${group}`));
    for (const pair of ['grape-raisin/rodent', 'xylitol/cat', 'rhubarb/dog', 'copper/fish', 'spider-plant/cat', 'ponytail-palm/cat', 'sage/dog', 'grape-ivy/dog', 'hoya/horse', 'daylily/dog', 'hydrangea/rabbit']) {
      expect(pairs).toContain(pair);
    }
    for (const item of DANGER_ITEMS) for (const group of DANGER_GROUPS) if (isDisputed(item, group)) expect(['dangerous', 'caution']).toContain(levelFor(item, group));
  });

  it('nomme l’espèce de rongeur pour toute petite quantité admise', () => {
    const allowed = Object.fromEntries(DANGER_ITEMS.filter((item) => levelFor(item, 'rodent') === 'safe_small').map((item) => [item.id, item.subjects]));
    expect(allowed).toEqual({ carrot: ['guinea_pig'], pear: ['guinea_pig'], broccoli: ['guinea_pig'], 'apple-flesh': ['hamster'], pumpkin: ['gerbil'], cucumber: ['gerbil'] });
  });

  it('signale les onze plantes que la source du lapin ne couvre que par une règle générale', () => {
    const ruled = DANGER_ITEMS.filter((item) => item.rabbitRule);
    expect(ruled).toHaveLength(11);
    expect(ruled.map((item) => item.id)).toEqual(expect.arrayContaining(['sago-palm', 'desert-rose']));
  });

  it('ne donne à un jeu que des réponses sourcées et non contestées', () => {
    const ids = (group: Parameters<typeof settledDangers>[0]) => settledDangers(group).map(({ item }) => item.id);
    expect(ids('cat')).toEqual(expect.arrayContaining(['lily', 'paracetamol']));
    for (const id of ['xylitol', 'rhubarb', 'spider-plant', 'ponytail-palm', 'sage', 'grape-ivy']) expect(ids('cat')).not.toContain(id);
    expect(ids('rabbit')).not.toContain('sago-palm');
    expect(ids('rodent')).not.toContain('carrot');
    expect(ids('amphibian')).toEqual([]);
    expect(ids('other')).toEqual([]);
    for (const group of DANGER_GROUPS) {
      for (const { item, level, signs, source: url } of settledDangers(group)) {
        expect(item.levels[group]).toEqual([level, DANGER_SOURCES.indexOf(url)]);
        expect(url).toMatch(/^https:\/\//);
        for (const sign of signs) expect(item.signs.some((entry) => entry.groups.includes(group) && entry.signs.includes(sign))).toBe(true);
      }
    }
    expect(settledDangers('horse').find(({ item }) => item.id === 'monstera')!.signs).not.toContain('vomiting');
  });
});

describe('recherche', () => {
  const gravest = (item: DangerItem) => DANGER_LEVELS.find((level) => Object.values(item.levels).some(([value]) => value === level))!;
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
      // Le nom d'une fiche rassurante peut laisser passer devant elle des plantes plus graves qui le portent : elle suit.
      const behind = missed.filter((item) => searchDangers(index, item.names[locale]).ambiguous);
      for (const item of behind) {
        const matches = searchDangers(index, item.names[locale]).matches;
        const at = matches.findIndex((match) => match.item.id === item.id);
        expect(at).toBeGreaterThan(0);
        expect(matches.slice(0, 3).every((match) => DANGER_LEVELS.indexOf(gravest(match.item)) < DANGER_LEVELS.indexOf(gravest(item)))).toBe(true);
      }
      expect(missed.filter((item) => !behind.includes(item)).map((item) => item.names[locale])).toEqual([]);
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

  it.each([
    ['fr', 'palmier', 'sago-palm'],
    ['fr', 'bambou', 'heavenly-bamboo'],
    ['fr', 'rose', 'desert-rose'],
    ['fr', 'pomme de terre', 'raw-green-potato'],
    ['fr', 'fougère', 'bracken-fern'],
    ['fr', 'jasmin', 'gardenia'],
    ['de', 'Bambus', 'heavenly-bamboo'],
    ['de', 'Palme', 'sago-palm'],
    ['de', 'Apfel', 'apple-seeds'],
    ['en', 'palm', 'sago-palm'],
    ['it', 'palma', 'sago-palm'],
    ['es', 'palmera', 'sago-palm'],
    ['pt', 'palmeira', 'sago-palm'],
  ] as const)('en %s, « %s » ne rassure pas : la fiche la plus grave vient en premier', (locale, query, id) => {
    const { answer, matches } = searchDangers(buildIndex(DANGER_ITEMS, locale), query);
    expect(answer).toBeNull();
    expect(matches[0].item.id).toBe(id);
  });

  it('« oreille d’éléphant » nomme deux plantes dans les six langues', () => {
    const names = { fr: 'oreille d’éléphant', en: 'elephant’s ear', es: 'oreja de elefante', de: 'Elefantenohr', it: 'orecchio di elefante', pt: 'orelha de elefante' };
    for (const locale of DANGER_LOCALES) {
      const { matches, ambiguous } = searchDangers(buildIndex(DANGER_ITEMS, locale), names[locale]);
      expect(ambiguous).toBe(true);
      expect(matches.slice(0, 2).map((match) => match.item.id).sort()).toEqual(['alocasia', 'taro']);
    }
  });

  it('juge la gravité pour l’animal choisi', () => {
    const en = buildIndex(DANGER_ITEMS, 'en');
    expect(searchDangers(en, 'lily', ['cat']).answer?.item.id).toBe('lily');
    // Le lis inquiète moins chez le chien que le muguet, que l'anglais appelle aussi « lily ».
    expect(searchDangers(en, 'lily', ['dog']).matches[0].item.id).toBe('lily-of-the-valley');
  });

  it('ne répond pas « sans danger » pour un mot que la fiche contient seulement', () => {
    // « caillou » : la plante caillou ne dit rien du caillou que le chien vient d'avaler.
    expect(searchDangers(fr, 'caillou').answer).toBeNull();
    expect(searchDangers(fr, 'coca').approximate).toBe(true);
    expect(searchDangers(buildIndex(DANGER_ITEMS, 'de'), 'Kirschlorbeer').matches.map((match) => match.item.id)).not.toContain('chlorinated-tap-water');
  });

  it.each([
    ['resin', 'grape-raisin'],
    ['raizin', 'grape-raisin'],
    ['oignion', 'onion-garlic'],
    ['iboprofene', 'ibuprofen'],
    ['xylithol', 'xylitol'],
    ['chcolat', 'chocolate'],
    ['antijel', 'antifreeze'],
    ['mon chien a mangé un oignon', 'onion-garlic'],
  ])('retrouve « %s », tapé d’une main qui tremble', (query, id) => {
    expect(top(query)).toBe(id);
  });

  it.each([
    // La phrase que l'on écrit dans l'urgence, avec des noms de deux ou trois lettres.
    ['fr', 'mon chat a mangé du lys', 'cat', 'lily'],
    ['fr', 'pollen de lys', 'cat', 'lily'],
    ['fr', 'mon chien a mangé un os', 'dog', 'bones'],
    ['fr', 'mon chat a mangé du thé', 'cat', 'caffeine'],
    ['fr', 'les ifs', 'horse', 'yew'],
    ['es', 'mi perro comió ajo', 'dog', 'onion-garlic'],
    ['it', 'il mio cane ha mangiato uva', 'dog', 'grape-raisin'],
    ['en', 'my horse ate yew', 'horse', 'yew'],
    ['en', 'my dog ate a grape', 'dog', 'grape-raisin'],
    ['de', 'mein Hund hat Knoblauch gefressen', 'dog', 'onion-garlic'],
    ['de', 'mein Hund hat Knochen gefressen', 'dog', 'bones'],
    ['en', 'Clorox', 'cat', 'bleach-disinfectants'],
    ['fr', 'chewing-gum sans sucre', 'dog', 'xylitol'],
  ] as const)('en %s, « %s » (%s) répond par la bonne fiche', (locale, query, group, id) => {
    expect(searchDangers(buildIndex(DANGER_ITEMS, locale), query, [group]).answer?.item.id).toBe(id);
  });

  it.each([
    // Ce qu'une fiche exclut ne la désigne pas : « fromage (sans ail ni oignon) ».
    ['fr', 'fromage à l’ail', 'onion-garlic'],
    ['en', 'garlic cheese', 'onion-garlic'],
    ['de', 'Käse mit Knoblauch', 'onion-garlic'],
    ['en', 'peanut butter with xylitol', 'xylitol'],
    ['it', 'ossa di pollo', 'bones'],
    ['de', 'Popcorn mit Salz', 'salt'],
    // Un mot composé ou mal écrit, dont une moitié est rassurante.
    ['de', 'Sagopalme', 'sago-palm'],
    ['de', 'Alpnveilchen', 'cyclamen'],
    ['de', 'Kidnybohnen', 'raw-dried-beans'],
    ['fr', 'poireaa', 'onion-garlic'],
    ['it', 'rose', 'desert-rose'],
    ['en', 'grape seed', 'grape-raisin'],
    ['fr', 'poulet', 'bones'],
  ] as const)('en %s, « %s » montre d’abord le danger', (locale, query, id) => {
    const { answer, matches } = searchDangers(buildIndex(DANGER_ITEMS, locale), query, ['dog']);
    expect(matches[0].item.id).toBe(id);
    expect(answer === null || answer.item.id === id).toBe(true);
  });

  it('ne présente jamais comme une réponse une liste où tout rassure', () => {
    for (const [locale, query] of [['fr', 'orchidée'], ['fr', 'violette'], ['fr', 'cacahuète'], ['en', 'pepper'], ['en', 'marigold'], ['de', 'Feuerbohnen'], ['it', 'alloro']] as const) {
      const { answer, approximate } = searchDangers(buildIndex(DANGER_ITEMS, locale), query, ['dog']);
      expect([query, answer, approximate]).toEqual([query, null, true]);
    }
  });

  it.each([
    ['fr', 'mon chien a mangé du '],
    ['en', 'my cat chewed '],
    ['es', 'mi perro comió '],
    ['de', 'meine Katze hat geleckt '],
    ['it', 'il mio cane ha mangiato '],
    ['pt', 'o meu cão comeu '],
  ] as const)('en %s, chaque nom et synonyme dangereux se retrouve au bout de « %s »', (locale, phrase) => {
    const index = buildIndex(DANGER_ITEMS, locale);
    const lost = DANGER_ITEMS.filter((item) => gravest(item) === 'dangerous').flatMap((item) =>
      [item.names[locale].replace(/ ?\(.*?\)/g, ''), ...item.aliases[locale]].filter((name) => !searchDangers(index, phrase + name).matches.some((match) => match.item.id === item.id)),
    );
    expect(lost).toEqual([]);
  });

  it.each([
    ['fr', 'carotte', 'et', 'sans sel'],
    ['en', 'carrot', 'and', 'without salt'],
    ['es', 'zanahoria', 'y', 'sin sal'],
    ['de', 'Karotte', 'und', 'ohne Salz'],
    ['it', 'carota', 'e', 'senza sale'],
    ['pt', 'cenoura', 'e', 'sem sal'],
  ] as const)('en %s, un aliment sûr (« %s ») à côté d’un danger ne rassure jamais et ne le cache pas', (locale, safe, and, without) => {
    const index = buildIndex(DANGER_ITEMS, locale);
    const wrong = DANGER_ITEMS.filter((item) => levelFor(item, 'dog') === 'dangerous').flatMap((item) => {
      // « Raw, green or sprouted potato » : le premier mot seul ne nomme rien.
      const name = item.names[locale].replace(/ ?\(.*?\)/g, '').replace(/^(Raw|Rohe),/, '$1').split(',')[0];
      return [`${safe} ${and} ${name}`, `${safe} ${without} ${and} ${name}`].filter((query) => {
        const { answer, matches } = searchDangers(index, query, ['dog']);
        return (answer && levelFor(answer.item, 'dog') !== 'dangerous') || !matches.slice(0, 5).some((match) => match.item.id === item.id);
      });
    });
    expect(wrong).toEqual([]);
  });

  it.each([
    ['fr', 'beurre de cacahuète sans sucre', 'dog', 'xylitol'],
    ['en', 'peanut butter without sugar', 'dog', 'xylitol'],
    ['de', 'Popcorn ohne Zucker', 'dog', 'xylitol'],
    ['it', 'burro di arachidi senza zucchero', 'dog', 'xylitol'],
    ['fr', 'pipette antipuces', 'cat', 'permethrin'],
    ['en', 'dog flea drops', 'cat', 'permethrin'],
    ['en', 'roses and lilies', 'cat', 'lily'],
    ['en', 'lillies', 'cat', 'lily'],
    ['fr', 'ognon', 'dog', 'onion-garlic'],
    ['en', 'narccissus', 'dog', 'daffodil'],
    ['de', 'Zimmerpalme', 'cat', 'sago-palm'],
    ['de', 'Eibenzweige', 'horse', 'yew'],
    ['de', 'Nüssen', 'dog', 'macadamia-nut'],
  ] as const)('en %s, « %s » (%s) met en tête le danger, pas son voisin', (locale, query, group, id) => {
    const { answer, matches } = searchDangers(buildIndex(DANGER_ITEMS, locale), query, [group]);
    expect(matches[0]?.item.id).toBe(id);
    expect(answer === null || answer.item.id === id).toBe(true);
  });

  it('un bout de mot reconnu n’empêche pas de chercher la faute de frappe', () => {
    const { approximate, matches } = searchDangers(buildIndex(DANGER_ITEMS, 'en'), 'metaldahyde', ['dog']);
    expect(approximate).toBe(true);
    expect(matches.map(({ item }) => item.id)).toContain('slug-pellets');
  });

  it('une marque mène au produit le plus grave qu’elle vend, pas seulement au moins grave', () => {
    const frontline = searchDangers(buildIndex(DANGER_ITEMS, 'fr'), 'frontline', ['cat']);
    expect(frontline.answer).toBeNull();
    expect(frontline.matches.map(({ item }) => item.id)).toEqual(['permethrin', 'fipronil']);
    for (const locale of DANGER_LOCALES) expect(searchDangers(buildIndex(DANGER_ITEMS, locale), 'Advantix', ['cat']).answer?.item.id).toBe('permethrin');
  });

  it('un nom courant partagé ne mène pas à la seule plante rassurante', () => {
    const index = buildIndex(DANGER_ITEMS, 'en');
    expect(searchDangers(index, 'money plant', ['bird']).matches[0].item.id).toBe('pothos');
    expect(searchDangers(index, 'rubber plant', ['dog']).matches[0].item.id).toBe('weeping-fig');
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
    expect(dangersPath('cat', undefined, 'chocolate')).toBe('/dangers?fiche=chocolate&groupe=cat');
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
    expect(guessCountry('en', ['en-GB'], 'America/Indianapolis')).toBe('US');
    expect(guessCountry('en', ['en-GB'], 'America/Coral_Harbour')).toBe('CA');
    expect(guessCountry('fr', ['en-US'], 'Pacific/Marquesas')).toBe('FR');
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
    expect(localTime(new Date('2026-12-27T12:00:00Z'), 'Europe/Paris')).toEqual({ date: '2026-12-27', day: 7, minute: 780 });
  });

  it('suit les jours fériés officiels belges, où le centre ouvre comme le week-end', () => {
    const be = emergencyCountry('BE')!;
    const holidays = be.holidays!;
    for (const date of ['2026-01-01', '2026-04-06', '2026-05-01', '2026-05-14', '2026-05-25', '2026-07-21', '2026-08-15', '2026-11-01', '2026-11-11', '2026-12-25', '2027-03-29', '2027-05-06', '2027-05-17']) {
      expect([date, isHoliday(date, holidays)]).toEqual([date, true]);
    }
    for (const date of ['2026-04-05', '2026-12-24', '2026-12-26', '2027-04-06']) expect([date, isHoliday(date, holidays)]).toEqual([date, false]);
    // Vendredi 25 décembre 2026, 9 h puis 10 h à Bruxelles : fermé puis ouvert, alors qu'un vendredi ordinaire ouvre à 8 h.
    expect(isOpen(be.services[0], new Date('2026-12-25T08:00:00Z'), be.timeZone, holidays)).toBe(false);
    expect(isOpen(be.services[0], new Date('2026-12-25T09:00:00Z'), be.timeZone, holidays)).toBe(true);
    expect(isOpen(be.services[0], new Date('2026-12-18T08:00:00Z'), be.timeZone, holidays)).toBe(true);
    expect(emergencyCountry('FR')!.holidays).toBeUndefined();
  });

  it('en voyage, donne le numéro du lieu, puis rend le choix au retour', () => {
    const home = { code: 'BE', place: 'FR' };
    expect(countryToShow(home, 'FR', 'FR')).toBe('BE');
    expect(countryToShow(home, 'ES', 'ES')).toBe('ES');
    expect(countryToShow(home, 'OTHER', 'OTHER')).toBe('OTHER');
    expect(countryToShow({ code: 'BE', place: null }, 'ES', 'ES')).toBe('BE');
    expect(countryToShow(home, null, 'FR')).toBe('BE');
    expect(countryToShow(null, 'ES', 'ES')).toBe('ES');
    expect(countryOfZone('Europe/Madrid')).toBe('ES');
    expect(countryOfZone('UTC')).toBeNull();
  });
});
