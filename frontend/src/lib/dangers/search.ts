/**
 * Recherche tolérante : accents, pluriels, mots composés et fautes légères, dans les six langues et en latin.
 * Une correspondance approchée est toujours signalée comme telle : sur une question de sécurité, on ne
 * répond pas à la place d'un autre mot.
 */
import { DANGER_LEVELS, DANGER_LOCALES, SHOWN_LEVELS, worstLevel, type DangerItem, type DangerLocale } from './data';
import type { DangerGroup } from './groups';

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    // « elephant's ear » et « elephant ear » : le même nom.
    .replace(/['’]s\b/g, '')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const list = (value: string) => value.split(' ');

/** Mots-outils des six langues : ils ne disent rien de ce qu'on cherche. */
const STOP = new Set(
  list(
    'a and au aux avec d da das de dei del della dem den der des di die do dos du e een ein eine el en et for gli i il in l la las le les los mit no o of oder ohne or os ou para per pour ' +
      'sans senza sem sin the to un una und une uno y z zu ' +
      // « Mon chien a mangé… » : la phrase que l'on écrit dans l'urgence.
      'mon ma mes mange avale my ate eaten swallowed mein meine hat gefressen mi ha comido tragado mio mia mangiato meu minha comeu',
  ),
);

/** L'animal et le geste, dans la langue de la page seulement : « leche » est un verbe français et le lait espagnol. */
const PHRASE: Record<DangerLocale, Set<string>> = {
  fr: new Set(list('chien chiens chienne chiot chat chats chatte chaton lapin lapine cheval oiseau perroquet furet hamster il elle ils on ai j c est qu que qui vient son sa ses notre leche mordu mordille croque ingere machouille bu bouffe grignote peu petit quelques dans')),
  en: new Set(list('dog dogs puppy cat cats kitten rabbit horse bird parrot ferret hamster he she it has have had just our her his chewed licked nibbled drank bit eat eating some a an from with on into got little')),
  es: new Set(list('perro perros perra cachorro gato gatos gata gatito conejo caballo pajaro loro huron hamster se le he ha comio lamio lamido mordio mordido masticado trago un poco con nuestro su')),
  de: new Set(list('hund hunde hundin welpe katze katzen kater kaninchen pferd vogel papagei frettchen hamster er sie es hatte ist unser unsere meiner verschluckt geleckt gekaut gebissen getrunken genascht angeknabbert geknabbert etwas ein bisschen am an von vom')),
  it: new Set(list('cane cani cagnolino cucciolo gatto gatti gattino coniglio cavallo uccello pappagallo furetto criceto ho si leccato morso masticato ingerito bevuto un po con dello del suo')),
  pt: new Set(list('cao caes cachorro cadela gato gatos gata gatinho coelho cavalo passaro papagaio furao hamster ele ela se lambeu mordeu mastigou engoliu bebeu um uma pouco com seu')),
};

/** Une manière de préparer n'est pas un aliment : « œuf cru » ne cherche pas tout ce qui est cru. */
const PREPARED = new Set(
  list('cru crue crus cuit cuite cuits raw cooked baked crudo cruda cocido cocida asado roh rohe rohes gekocht gekochte cotto cotta cozido cozida cozinhado blanc blanche white blanco weiss bianco branco rouge red rojo rot rosso vermelho petit small vert verte green verde grun'),
);

/** Une partie de plante désigne la plante, sans promettre que cette partie est aussi sûre que le reste. */
const PARTS: Record<DangerLocale, Set<string>> = {
  fr: new Set(list('pollen fleur fleurs feuille feuilles petale petales bouquet bulbe bulbes tige tiges racine racines eau vase morceau morceaux bout')),
  en: new Set(list('pollen flower flowers leaf leaves petal petals bouquet bulb bulbs stem stems root roots water vase piece pieces')),
  es: new Set(list('polen flor flores hoja hojas petalo petalos ramo bulbo bulbos tallo tallos raiz raices agua jarron trozo trozos')),
  de: new Set(list('pollen blute bluten blatt blatter strauss stiel stiele wurzel wurzeln wasser vase stuck')),
  it: new Set(list('polline fiore fiori foglia foglie petalo petali mazzo bulbo bulbi gambo gambi radice radici acqua vaso pezzo pezzi')),
  pt: new Set(list('polen flor flores folha folhas petala petalas ramo bolbo bolbos caule caules raiz raizes agua jarra pedaco pedacos')),
};

/** « Fromage (sans ail ni oignon) » : ce que la fiche exclut n'est pas ce dont elle parle. */
const WITHOUT = new Set(list('sans ni without ohne kein keine sin senza sem nem'));
/** « Sans sucre » annonce souvent le xylitol, mortel pour le chien : le mot reste dans la recherche. */
const SUGAR = new Set(list('sucre sucres sugar azucar azucares zucker zucchero zuccheri acucar acucares'));
/** « non bleu », « no seeds » : une négation seulement en précision, car « non-stick » et « no comer » sont des noms. */
const NOT = new Set(list('no not non nao'));

/** Deux orthographes admises du même mot. Le lys tue des chats : la recherche ne doit pas buter dessus. */
const SPELLINGS: Record<string, string> = { lys: 'lis', lillies: 'lilies', lilly: 'lily', ognon: 'oignon', ognons: 'oignons', herbes: 'herbe', cocoa: 'cacao' };

const words = (value: string) => normalizeText(value).split(' ').filter(Boolean).map((word) => SPELLINGS[word] ?? word);
const orAll = (kept: string[], all: string[]) => (kept.length > 0 ? kept : all);

/** Ce dont parle une étiquette, et ce qu'elle dit ne pas contenir. */
function sides(label: string): { about: string; excluded: string[] } {
  const about: string[] = [];
  const excluded: string[] = [];
  for (const [at, part] of label.split(/[()]/).entries()) {
    let without = false;
    for (const [piece, segment] of part.split(',').entries()) {
      const kept: string[] = [];
      const said = words(segment);
      for (const [n, word] of said.entries()) {
        if (WITHOUT.has(word) || ((at % 2 === 1 || piece > 0) && NOT.has(word))) without = true;
        else if (!without || (SUGAR.has(word) && WITHOUT.has(said[n - 1]))) kept.push(word);
        else if (!STOP.has(word)) excluded.push(word);
      }
      about.push(kept.join(' '));
    }
  }
  return { about: about.filter(Boolean).join(' '), excluded };
}

interface Query {
  text: string;
  asked: string[];
  tokens: string[];
  /** Une partie de plante, ou un « sans » : la fiche de la plante ou de l'aliment ne suffit pas à rassurer. */
  partly: boolean;
}

function readQuery(query: string, { locale, own, phrases }: DangerIndex): Query {
  const all = words(query);
  const text = all.join(' ');
  // « herbe aux chats », « water hemlock » : l'animal ou l'eau font ici partie du nom.
  const named = new Set(phrases.filter((phrase) => ` ${text} `.includes(` ${phrase} `)).flatMap(list));
  // « fromage sans ail ni oignon » : ni l'un ni l'autre n'a été mangé. Le mot collé à « sans » seulement :
  // dans « carotte sans sel et raisin », le raisin l'a été.
  const eaten = all.filter((word, at) => !WITHOUT.has(word) && (!WITHOUT.has(all[at - 1]) || SUGAR.has(word)));
  const says = (sets: Set<string>[]) => (word: string) => own.has(word) || named.has(word) || !sets.some((set) => set.has(word));
  const meant = eaten.filter((word) => own.has(word) || !STOP.has(word)).filter(says([PHRASE[locale]]));
  const tokens = meant.filter(says([PARTS[locale]]));
  return { text, asked: all, tokens: orAll(tokens, orAll(meant, all)), partly: eaten.length < all.length || (tokens.length > 0 && tokens.length < meant.length) };
}

/** Distance d'édition (transposition comprise), abandonnée dès qu'elle dépasse `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    if (Math.min(...row) > max) return max + 1;
    before = previous;
    previous = row;
  }
  return previous[b.length];
}

/** Terminaisons de pluriel et de genre des six langues : « tulipes », « Tulpen », « patate », « gigli ». */
function sameStem(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  // « if » et « ifs », « os » : l'if tue en deux lettres.
  if (short.length === 2) return long === `${short}s`;
  if (short.length < 2) return false;
  if (long.startsWith(short)) return /^(s|es|e|n|en|er|i|o)$/.test(long.slice(short.length)) || (long === `${short}x` && short.endsWith('u'));
  if (long.endsWith('ies') && short.endsWith('y')) return long.slice(0, -3) === short.slice(0, -1);
  // « rosa » et « rose », « giglio » et « gigli » ; « coca » n'est pas « coco », « mango » n'est pas « mange ».
  if (a.length !== b.length || a.slice(0, -1) !== b.slice(0, -1)) return false;
  const ends = [a.slice(-1), b.slice(-1)].sort().join('');
  return ends === 'ae' ? a.length >= 4 : a.length >= 5 && ['ao', 'io', 'ei'].includes(ends);
}

const EXACT = 0;
const PLURAL = 1;
const PREFIX = 2;
const INSIDE = 3;
const FUZZY = 6;
const NONE = Number.POSITIVE_INFINITY;

type WordScore = (query: string, word: string, foreign: boolean) => number;

/** Le même mot revient dans des centaines de noms : il ne se compare qu'une fois, pour rester vif sur un téléphone lent. */
function once(score: WordScore): WordScore {
  const known = new Map<string, [Map<string, number>, Map<string, number>]>();
  return (query, word, foreign) => {
    let pair = known.get(query);
    if (!pair) known.set(query, (pair = [new Map(), new Map()]));
    const scores = pair[foreign ? 1 : 0];
    let value = scores.get(word);
    if (value === undefined) scores.set(word, (value = score(query, word, foreign)));
    return value;
  };
}

const wordScore: WordScore = (query, word, foreign) => {
  if (query === word) return EXACT;
  if (sameStem(query, word)) return PLURAL;
  // Dans une autre langue, un début de mot ne prouve rien : « riz » n'est pas « Rizinus » (le ricin).
  if (word.startsWith(query) && query.length >= (foreign ? 5 : 2)) return PREFIX;
  // Mots composés, par un bout ou par l'autre : « Knoblauchzehe », « Kakaopulver », mais pas « chlor » dans « Kirschlorbeer ».
  if (!foreign && ((query.length >= 4 && word.endsWith(query)) || (word.length >= 5 && (query.startsWith(word) || query.endsWith(word))))) return INSIDE;
  return NONE;
};

/** Écrit comme on l'entend, d'une main qui tremble : « resin » pour raisin, « ibuprofaine », « xylithol ». */
const sounds = new Map<string, string>();
function sound(word: string): string {
  const known = sounds.get(word);
  if (known !== undefined) return known;
  // Les noms sont en nombre fini, pas ce qui est tapé.
  if (sounds.size > 20_000) sounds.clear();
  const heard = word
    .replace(/(?:ai|ei|ay|ey)/g, 'e')
    .replace(/(?:eau|au)/g, 'o')
    .replace(/ph/g, 'f')
    .replace(/(?:sch|sh)/g, 'ch')
    .replace(/z/g, 's')
    .replace(/y/g, 'i')
    .replace(/(?:qu|ck|k)/g, 'c')
    .replace(/(?<!c)h/g, '')
    .replace(/(.)\1/g, '$1');
  sounds.set(word, heard);
  return heard;
}

const fuzzyScore: WordScore = (query, word, foreign) => {
  if (foreign) return NONE;
  if (query.length < 4) return NONE;
  const [heard, meant] = [sound(query), sound(word)];
  if (heard === meant) return FUZZY;
  if (query.length === 4) return word[0] === query[0] && editDistance(query, word, 1) <= 1 ? FUZZY + 1 : NONE;
  const max = query.length >= 8 ? 2 : 1;
  if (heard.length >= 5 && editDistance(heard, meant, 1) <= 1) return FUZZY + 1;
  if (word[0] !== query[0]) return NONE;
  // Le mot peut être en cours de frappe : on compare aussi à son début.
  const distance = Math.min(editDistance(query, word, max), word.length > query.length ? editDistance(query, word.slice(0, query.length), max) : max + 1);
  return distance <= max ? FUZZY + distance : NONE;
};

interface Term {
  text: string;
  words: string[];
  /** Chaque nom à lui seul, sans la précision entre parenthèses : « Lait et produits laitiers » se cherche par « lait ». */
  names: string[][];
  /** Ce que la fiche dit ne pas contenir. */
  excluded: string[];
  label: string;
  /** 0 : nom dans la langue de la page ; plus grand : synonyme, autre langue, latin. */
  weight: number;
  alias: boolean;
  foreign: boolean;
}

const separateNames = (label: string) =>
  label
    .replace(/\(.*?\)/g, '')
    .split(/,|\s(?:et|ou|and|or|y|und|oder|e|o)\s/)
    .map((name) => sides(name).about.split(' ').filter(Boolean))
    .filter((name) => name.length > 0);

export interface DangerIndexEntry {
  item: DangerItem;
  terms: Term[];
}

export interface DangerIndex {
  locale: DangerLocale;
  entries: DangerIndexEntry[];
  /** Les noms dans la langue de la page, d'un seul mot : « os » et « thé » y sont des dangers, pas des articles. */
  own: Set<string>;
  /** Où se trouve chaque mot, et chaque nom entier : une recherche ne relit que les fiches qui les portent. */
  places: Map<string, { own: Set<DangerItem>; foreign: Set<DangerItem> }>;
  texts: Map<string, Set<DangerItem>>;
  /** Les noms de plusieurs mots où l'animal, ou une partie de plante, compte. */
  phrases: string[];
}

export function buildIndex(items: readonly DangerItem[], locale: DangerLocale): DangerIndex {
  const own = new Set(
    items
      .flatMap((item) => [...separateNames(item.names[locale]), ...item.aliases[locale].map(words)])
      .filter((name) => name.length === 1)
      .map(([name]) => name),
  );
  const term = (label: string, weight: number, alias: boolean, foreign = false): Term => {
    const all = words(label);
    const { about, excluded } = sides(label);
    const named = orAll(about.split(' ').filter(Boolean), all);
    return { text: all.join(' '), words: orAll(named.filter((word) => !STOP.has(word) || (!foreign && own.has(word))), named), names: alias ? [all] : separateNames(label), excluded, label, weight, alias, foreign };
  };
  const entries = items.map((item) => ({
    item,
    terms: [
      term(item.names[locale], 0, false),
      ...item.aliases[locale].map((alias) => term(alias, 0.5, true)),
      ...(item.latin ? [term(item.latin, 0.6, false)] : []),
      ...DANGER_LOCALES.filter((l) => l !== locale).flatMap((l) => [term(item.names[l], 1, true, true), ...item.aliases[l].map((alias) => term(alias, 1.2, true, true))]),
    ],
  }));
  const places: DangerIndex['places'] = new Map();
  const texts: DangerIndex['texts'] = new Map();
  for (const { item, terms } of entries)
    for (const { words: named, text, foreign } of terms) {
      for (const word of named) {
        const place = places.get(word) ?? { own: new Set(), foreign: new Set() };
        places.set(word, place);
        place[foreign ? 'foreign' : 'own'].add(item);
      }
      texts.set(text, (texts.get(text) ?? new Set()).add(item));
    }
  const inside = (name: string) => list(name).some((word) => PHRASE[locale].has(word) || PARTS[locale].has(word));
  const phrases = items.flatMap((item) => [...separateNames(item.names[locale]).map((name) => name.join(' ')), ...item.aliases[locale].map((alias) => words(alias).join(' '))]).filter((name) => name.includes(' ') && inside(name));
  return { locale, entries, own, phrases, places, texts };
}

export interface DangerMatch {
  item: DangerItem;
  score: number;
  /** Chaque mot cherché se trouve en entier dans un nom de la fiche. */
  exact: boolean;
  /** Le mot cherché est à lui seul un nom de la fiche : « lis », et non « palmier » pour « palmier d'Arec ». */
  whole: boolean;
  /** `whole`, dans la langue de la page ou en latin. */
  native: boolean;
  /** Trouvée dans la langue de la page, ou par son nom entier dans une autre. */
  sure: boolean;
  /** Synonyme par lequel la fiche a été trouvée, quand son nom affiché ne le dit pas. */
  via?: string;
}

export interface DangerResults {
  matches: DangerMatch[];
  /** Vrai quand rien ne correspond vraiment : ce sont des propositions, pas une réponse. */
  approximate: boolean;
  /** La fiche demandée, quand le mot n'en désigne qu'une et qu'aucune plus grave ne porte ce mot. */
  answer: DangerMatch | null;
  /** Le mot peut désigner plusieurs fiches : elles viennent de la plus grave à la moins grave. */
  ambiguous: boolean;
}

function scoreTerm(query: string, tokens: string[], term: Term, score: WordScore): number {
  if (term.text === query) return term.weight;
  let total = 0;
  for (const token of tokens) {
    // « thé » s'écrit comme l'article anglais : un mot-outil ne trouve rien dans une autre langue.
    if (term.foreign && STOP.has(token)) return NONE;
    let best = NONE;
    term.words.forEach((word, index) => {
      // Le mot de tête compte plus que la suite : « lait » avant « chocolat au lait ».
      best = Math.min(best, score(token, word, term.foreign) + Math.min(index, 3) * 0.2);
    });
    if (best === NONE) return NONE;
    total += best;
  }
  return 1 + total + term.weight + Math.min(term.words.length, 6) * 0.05;
}

const gravity = (item: DangerItem) => Math.min(...Object.values(item.levels).map(([level]) => DANGER_LEVELS.indexOf(level)));

const holds = (term: Term, tokens: string[]) => tokens.every((token) => term.words.some((word) => token === word || sameStem(token, word)));

/** « fromage à l'ail » : la fiche du fromage sans ail répondrait le contraire de la vérité. */
function denies(terms: Term[], tokens: string[]): boolean {
  const own = terms.filter((term) => !term.foreign);
  if (!own.some((term) => term.excluded.length > 0)) return false;
  return tokens.some((token) => own.some((term) => term.excluded.some((word) => token === word || sameStem(token, word) || (word.length >= 4 && token.endsWith(word)))) && !own.some((term) => holds(term, [token])));
}

/** Les fiches qui portent chacun des mots cherchés, avant de juger lequel de leurs noms répond le mieux. */
function candidates({ places, texts }: DangerIndex, { text, tokens }: Query, score: WordScore): Set<DangerItem> {
  const carriers = tokens.map((token) => {
    const items = new Set<DangerItem>();
    for (const [word, { own, foreign }] of places) {
      if (own.size > 0 && score(token, word, false) !== NONE) for (const item of own) items.add(item);
      if (foreign.size > 0 && score(token, word, true) !== NONE) for (const item of foreign) items.add(item);
    }
    return items;
  });
  const [first, ...others] = carriers.sort((a, b) => a.size - b.size);
  return new Set([...(texts.get(text) ?? []), ...[...(first ?? [])].filter((item) => others.every((items) => items.has(item)))]);
}

function run(index: DangerIndex, query: Query, score: WordScore): DangerMatch[] {
  const { text, asked, tokens } = query;
  const possible = candidates(index, query, score);
  // Dans une autre langue, seul le nom exact compte : l'anglais « clorox » n'est pas le pluriel de l'espagnol « cloro ».
  const same = (term: Term) =>
    term.text === text ||
    (!term.foreign &&
      term.names.some((name) => {
        const equals = (said: string[], meant: string[]) => said.length === meant.length && said.every((word, at) => word === meant[at] || sameStem(word, meant[at]));
        return equals(asked, name) || equals(tokens, orAll(name.filter((word) => !STOP.has(word)), name));
      }));
  const found: DangerMatch[] = [];
  for (const { item, terms } of index.entries) {
    if (!possible.has(item)) continue;
    const native = terms.some((term) => !term.foreign && same(term));
    const whole = native || terms.some(same);
    if (!whole && denies(terms, tokens)) continue;
    let best: { score: number; term: Term } | null = null;
    for (const term of terms) {
      const value = scoreTerm(text, tokens, term, score);
      if (value !== NONE && (!best || value < best.score)) best = { score: value, term };
    }
    if (!best) continue;
    const wanted = best.term;
    // « Trouvé avec « pomme » » n'apprend rien quand la fiche s'appelle déjà « Pomme ».
    const named = tokens.every((token) => terms[0].words.some((word) => word.startsWith(token) || sameStem(token, word)));
    // Dans sa langue, un mot peut être tout le début d'un nom plus long ; dans une autre, seul le nom entier compte.
    const exact = whole || terms.some((term) => !term.foreign && holds(term, tokens));
    found.push({ item, score: best.score, exact, whole, native, sure: whole || !wanted.foreign, ...(wanted.alias && !named ? { via: wanted.label } : {}) });
  }
  return found.sort((a, b) => a.score - b.score || gravity(a.item) - gravity(b.item));
}

/**
 * Le mot cherché ouvre-t-il un nom de cette fiche, ou figure-t-il dans son nom affiché, seul ou au bout d'un
 * mot composé (« Himmelsbambus », « Apfelkerne ») ? « lait » n'ouvre pas « chocolat au lait ».
 * `anywhere` : avant de rassurer, sa seule présence suffit. « poulet » figure aussi dans « os de poulet ».
 */
function carries({ terms }: DangerIndexEntry, tokens: string[], anywhere: boolean): boolean {
  const has = (names: string[], token: string) => names.some((word) => token === word || sameStem(token, word) || (token.length >= 4 && word.endsWith(token)) || (token.length >= 5 && word.startsWith(token)));
  return terms.some((term, at) => !term.foreign && tokens.every((token) => has(term.words, token)) && (anywhere || at === 0 || has([term.words[0]], tokens[0])));
}

/** À défaut de tous les mots, chacun à son tour : tel quel d'abord, même en deux lettres, sinon tel qu'il s'entend. */
function runEach(index: DangerIndex, query: Query): { matches: DangerMatch[]; leading: Set<string> } {
  const partial: WordScore = (a, b, foreign) => {
    const value = wordScore(a, b, foreign);
    return value <= PLURAL || (value === PREFIX && a.length >= 4) ? value : NONE;
  };
  const best = new Map<string, DangerMatch>();
  const leading = new Set<string>();
  // Une fiche écartée pour la phrase entière (« fromage à l'ail ») ne revient pas par un seul de ses mots.
  const allowed: DangerIndex = { ...index, entries: index.entries.filter(({ terms }) => !denies(terms, query.tokens)) };
  for (const token of orAll(query.tokens.filter((word) => !PREPARED.has(word)), query.tokens)) {
    const alone: Query = { text: token, asked: [token], tokens: [token], partly: false };
    const plain = run(allowed, alone, once(partial));
    const hits = plain.length > 0 ? plain : run(allowed, alone, once(fuzzyScore));
    if (hits.length > 0) leading.add(hits[0].item.id);
    for (const match of hits) {
      const known = best.get(match.item.id);
      if (!known || match.score < known.score) best.set(match.item.id, match);
    }
  }
  return { matches: [...best.values()], leading };
}

const PROPOSED = 8;

/**
 * `selection` : les animaux concernés. La gravité se juge pour eux : « lily » nomme le lis, à surveiller
 * chez le chien, et le muguet, qui peut le tuer.
 */
export function searchDangers(index: DangerIndex, typed: string, selection: readonly DangerGroup[] = []): DangerResults {
  if (words(typed).join('').length < 2) return { matches: [], approximate: false, answer: null, ambiguous: false };
  const query = readQuery(typed, index);
  const level = (item: DangerItem) => (selection.length > 0 ? SHOWN_LEVELS.indexOf(worstLevel(item, selection)) : gravity(item));
  const reassuring = (match: DangerMatch) => level(match.item) >= (selection.length > 0 ? SHOWN_LEVELS.indexOf('unknown') : DANGER_LEVELS.indexOf('safe_small'));
  const gravest = (matches: DangerMatch[]) => [...matches].sort((a, b) => level(a.item) - level(b.item) || gravity(a.item) - gravity(b.item) || a.score - b.score);

  // Les fiches que chaque mot désigne le mieux échappent à la coupe : « roses et lis » montre le lis.
  const propose = (matches: DangerMatch[], leading: Set<string> = new Set()): DangerResults => {
    // La gravité d'abord, puis la fiche que le mot désigne le mieux.
    const sorted = gravest(matches).sort((a, b) => level(a.item) - level(b.item) || Number(leading.has(b.item.id)) - Number(leading.has(a.item.id)));
    const kept = new Set([...sorted.filter((match) => leading.has(match.item.id)), ...sorted].slice(0, Math.max(PROPOSED, leading.size)));
    return { matches: sorted.filter((match) => kept.has(match)), approximate: true, answer: null, ambiguous: false };
  };

  const strict = run(index, query, once(wordScore));
  const nearly = (): { matches: DangerMatch[]; leading: Set<string> } => {
    const close = run(index, query, once((a, b, foreign) => Math.min(wordScore(a, b, foreign), fuzzyScore(a, b, foreign))));
    return close.length > strict.length || query.tokens.length === 1 ? { matches: close, leading: new Set() } : runEach(index, query);
  };
  if (strict.length > 0) {
    const whole = strict.filter((match) => match.whole);
    const exact = strict.filter((match) => match.exact);
    const only = whole.length === 1 ? whole[0] : whole.length === 0 && exact.length === 1 && strict.length === 1 && !reassuring(exact[0]) ? exact[0] : null;
    if (only) {
      const calm = reassuring(only);
      const carrying = index.entries.filter((entry) => carries(entry, query.tokens, calm));
      const unknown = selection.length > 0 && worstLevel(only.item, selection) === 'unknown';
      const graver =
        carrying.some(({ item }) => item !== only.item && level(item) < level(only.item)) ||
        // « pipette antipuces » : rien de sourcé pour l'une ne doit pas cacher celle qui tue les chats.
        (unknown && index.entries.some((entry) => level(entry.item) < level(only.item) && query.tokens.some((token) => carries(entry, [token], true))));
      const named = index.entries.some(({ item, terms }) => item === only.item && terms.some((term) => !term.foreign && term.text === query.text));
      if (!graver && !(calm && ((query.partly && !named) || !only.native)) && (only.whole || carrying.some(({ item }) => item === only.item))) {
        return { matches: [only, ...strict.filter((match) => match !== only)], approximate: false, answer: only, ambiguous: false };
      }
    }
    // Rien que du rassurant, rien dans la langue de la page, ou seulement un bout de mot (« ognon » dans « trognon ») :
    // le mot est peut-être mal écrit, et le danger à côté.
    const inside = run(index, query, once((a, b, foreign) => (wordScore(a, b, foreign) < INSIDE ? wordScore(a, b, foreign) : NONE))).length === 0;
    if (inside || strict.every(reassuring) || !strict.some((match) => match.sure)) {
      const known = new Set(strict.map((match) => match.item.id));
      const near = nearly();
      const added = near.matches.filter((match) => !known.has(match.item.id) && (inside || !reassuring(match)));
      if (inside || added.length > 0 || strict.every(reassuring)) return propose([...added, ...strict], near.leading);
    }
    // Rien que du rassurant sous ce mot exact : les fiches voisines plus graves passent devant.
    const pool = exact.some((match) => !reassuring(match)) ? exact : strict;
    return { matches: [...gravest(pool), ...strict.filter((match) => !pool.includes(match))], approximate: false, answer: null, ambiguous: exact.length > 0 && pool.length > 1 };
  }
  const near = nearly();
  return propose(near.matches, near.leading);
}
