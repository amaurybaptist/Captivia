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

/** Mots-outils des six langues : ils ne disent rien de ce qu'on cherche. */
const STOP = new Set(
  ('a au aux avec d da das de dei del della dem den der des di die do dos du e een ein eine el en et for gli i il in l la las le les los mit no o of oder ohne or os ou para per pour ' +
    'sans senza sem sin the to un una und une uno y z zu ' +
    // « Mon chien a mangé… » : la phrase que l'on écrit dans l'urgence.
    'mon ma mes mange avale my ate eaten swallowed mein meine hat gefressen mi ha comido tragado mio mia mangiato meu minha comeu').split(' '),
);

/** Deux orthographes admises du même mot. Le lys tue des chats : la recherche ne doit pas buter dessus. */
const SPELLINGS: Record<string, string> = { lys: 'lis', herbes: 'herbe', cocoa: 'cacao' };

const words = (value: string) => normalizeText(value).split(' ').filter(Boolean).map((word) => SPELLINGS[word] ?? word);
function significant(value: string): string[] {
  const all = words(value);
  const kept = all.filter((word) => !STOP.has(word));
  return kept.length > 0 ? kept : all;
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
  if (short.length < 3) return false;
  if (long.startsWith(short)) return /^(s|x|es|e|n|en|er|i|o)$/.test(long.slice(short.length));
  if (long.endsWith('ies') && short.endsWith('y')) return long.slice(0, -3) === short.slice(0, -1);
  // Cinq lettres au moins : « coca » n'est pas « coco ».
  return a.length === b.length && a.length >= 5 && a.slice(0, -1) === b.slice(0, -1) && /[aeio]$/.test(a) && /[aeio]$/.test(b);
}

const EXACT = 0;
const PLURAL = 1;
const PREFIX = 2;
const INSIDE = 3;
const FUZZY = 6;
const NONE = Number.POSITIVE_INFINITY;

type WordScore = (query: string, word: string, foreign: boolean) => number;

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
function sound(word: string): string {
  return word
    .replace(/(?:ai|ei|ay|ey)/g, 'e')
    .replace(/(?:eau|au)/g, 'o')
    .replace(/ph/g, 'f')
    .replace(/(?:sch|sh)/g, 'ch')
    .replace(/z/g, 's')
    .replace(/y/g, 'i')
    .replace(/(?:qu|ck|k)/g, 'c')
    .replace(/(?<!c)h/g, '')
    .replace(/(.)\1/g, '$1');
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
    .map(words)
    .filter((name) => name.length > 0);

export interface DangerIndexEntry {
  item: DangerItem;
  terms: Term[];
}

export function buildIndex(items: readonly DangerItem[], locale: DangerLocale): DangerIndexEntry[] {
  const term = (label: string, weight: number, alias: boolean, foreign = false): Term => ({ text: words(label).join(' '), words: words(label), names: alias ? [words(label)] : separateNames(label), label, weight, alias, foreign });
  return items.map((item) => ({
    item,
    terms: [
      term(item.names[locale], 0, false),
      ...item.aliases[locale].map((alias) => term(alias, 0.5, true)),
      ...(item.latin ? [term(item.latin, 0.6, false)] : []),
      ...DANGER_LOCALES.filter((l) => l !== locale).flatMap((l) => [term(item.names[l], 1, true, true), ...item.aliases[l].map((alias) => term(alias, 1.2, true, true))]),
    ],
  }));
}

export interface DangerMatch {
  item: DangerItem;
  score: number;
  /** Chaque mot cherché se trouve en entier dans un nom de la fiche. */
  exact: boolean;
  /** Le mot cherché est à lui seul un nom de la fiche : « lis », et non « palmier » pour « palmier d'Arec ». */
  whole: boolean;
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

function scoreTerm(query: string, tokens: string[], term: Term, score: WordScore, every: boolean): number {
  if (term.text === query) return term.weight;
  let total = 0;
  let matched = 0;
  for (const token of tokens) {
    // « thé » s'écrit comme l'article anglais : un mot-outil ne trouve rien dans une autre langue.
    if (term.foreign && STOP.has(token)) return NONE;
    let best = NONE;
    term.words.forEach((word, index) => {
      // Le mot de tête compte plus que la suite : « lait » avant « chocolat au lait ».
      best = Math.min(best, score(token, word, term.foreign) + Math.min(index, 3) * 0.2);
    });
    if (best === NONE) {
      if (every) return NONE;
      continue;
    }
    matched += 1;
    total += best;
  }
  if (matched === 0) return NONE;
  return 1 + total + term.weight + (tokens.length - matched) * 4 + Math.min(term.words.length, 6) * 0.05;
}

const gravity = (item: DangerItem) => Math.min(...Object.values(item.levels).map(([level]) => DANGER_LEVELS.indexOf(level)));

function run(index: DangerIndexEntry[], query: string, score: WordScore, every: boolean): DangerMatch[] {
  const asked = words(query);
  const text = asked.join(' ');
  const tokens = significant(query);
  const same = (term: Term) => term.text === text || term.names.some((name) => name.length === asked.length && asked.every((word, at) => word === name[at] || sameStem(word, name[at])));
  const contains = (term: Term) => tokens.every((token) => term.words.some((word) => token === word || sameStem(token, word)));
  const found: DangerMatch[] = [];
  for (const { item, terms } of index) {
    let best: { score: number; term: Term } | null = null;
    for (const term of terms) {
      const value = scoreTerm(text, tokens, term, score, every);
      if (value !== NONE && (!best || value < best.score)) best = { score: value, term };
    }
    if (!best) continue;
    const wanted = best.term;
    const whole = terms.some(same);
    // « Trouvé avec « pomme » » n'apprend rien quand la fiche s'appelle déjà « Pomme ».
    const named = tokens.every((token) => terms[0].words.some((word) => word.startsWith(token) || sameStem(token, word)));
    // Dans sa langue, un mot peut être tout le début d'un nom plus long ; dans une autre, seul le nom entier compte.
    const exact = whole || (every && terms.some((term) => !term.foreign && contains(term)));
    found.push({ item, score: best.score, exact, whole, ...(wanted.alias && !named ? { via: wanted.label } : {}) });
  }
  return found.sort((a, b) => a.score - b.score || gravity(a.item) - gravity(b.item));
}

/**
 * Le mot cherché ouvre-t-il un nom de cette fiche, ou figure-t-il dans son nom affiché, seul ou au bout d'un
 * mot composé (« Himmelsbambus », « Apfelkerne ») ? « lait » n'ouvre pas « chocolat au lait ».
 */
function carries({ terms }: DangerIndexEntry, query: string): boolean {
  const tokens = significant(query);
  const has = (list: string[], token: string) => list.some((word) => token === word || sameStem(token, word) || (token.length >= 4 && word.endsWith(token)) || (token.length >= 5 && word.startsWith(token)));
  return terms.some((term, at) => !term.foreign && tokens.every((token) => has(term.words, token)) && (at === 0 || has([term.words[0]], tokens[0])));
}

/**
 * `selection` : les animaux concernés. La gravité se juge pour eux : « lily » nomme le lis, à surveiller
 * chez le chien, et le muguet, qui peut le tuer.
 */
export function searchDangers(index: DangerIndexEntry[], query: string, selection: readonly DangerGroup[] = []): DangerResults {
  if (words(query).join('').length < 2) return { matches: [], approximate: false, answer: null, ambiguous: false };
  const level = (item: DangerItem) => (selection.length > 0 ? SHOWN_LEVELS.indexOf(worstLevel(item, selection)) : gravity(item));
  const reassuring = (match: DangerMatch) => level(match.item) >= (selection.length > 0 ? SHOWN_LEVELS.indexOf('unknown') : DANGER_LEVELS.indexOf('safe_small'));
  const gravest = (list: DangerMatch[]) => [...list].sort((a, b) => level(a.item) - level(b.item) || gravity(a.item) - gravity(b.item) || a.score - b.score);

  const strict = run(index, query, wordScore, true);
  if (strict.length > 0) {
    const entries = new Map(index.map((entry) => [entry.item.id, entry]));
    const whole = strict.filter((match) => match.whole);
    const exact = strict.filter((match) => match.exact);
    const only = whole.length === 1 ? whole[0] : whole.length === 0 && exact.length === 1 && strict.length === 1 && !reassuring(exact[0]) && carries(entries.get(exact[0].item.id)!, query) ? exact[0] : null;
    if (only && !strict.some((match) => match !== only && level(match.item) < level(only.item) && carries(entries.get(match.item.id)!, query))) {
      return { matches: [only, ...strict.filter((match) => match !== only)], approximate: false, answer: only, ambiguous: false };
    }
    // Rien que du rassurant sous ce mot exact : les fiches voisines plus graves passent devant.
    const pool = exact.some((match) => !reassuring(match)) ? exact : strict;
    return { matches: [...gravest(pool), ...strict.filter((match) => !pool.includes(match))], approximate: false, answer: null, ambiguous: exact.length > 0 && pool.length > 1 };
  }

  const proposals = (matches: DangerMatch[]) => ({ matches: matches.slice(0, 8), approximate: true, answer: null, ambiguous: false });
  const close = run(index, query, (a, b, foreign) => Math.min(wordScore(a, b, foreign), fuzzyScore(a, b, foreign)), true);
  if (close.length > 0) return proposals(close);
  // « feuilles de laurier du jardin » : à défaut de tous les mots, ceux qui comptent.
  const major: WordScore = (a, b, foreign) => {
    const value = a.length >= 4 ? wordScore(a, b, foreign) : NONE;
    return value <= PREFIX ? value : NONE;
  };
  return proposals(run(index, query, major, false));
}
