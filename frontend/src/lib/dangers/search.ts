/**
 * Recherche tolérante : accents, pluriels, mots composés et fautes légères, dans les six langues et en latin.
 * Une correspondance approchée est toujours signalée comme telle : sur une question de sécurité, on ne
 * répond pas à la place d'un autre mot.
 */
import { DANGER_LEVELS, DANGER_LOCALES, type DangerItem, type DangerLocale } from './data';

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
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
    'sans senza sem sin the to un una und une uno y z zu').split(' '),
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
  return a.length === b.length && a.length >= 4 && a.slice(0, -1) === b.slice(0, -1) && /[aeio]$/.test(a) && /[aeio]$/.test(b);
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
  // Mots composés : « Schokoladeneis », « Knoblauchzehe », « Kakaopulver ».
  if (!foreign && ((query.length >= 4 && word.includes(query)) || (word.length >= 5 && query.includes(word)))) return INSIDE;
  return NONE;
};

const fuzzyScore: WordScore = (query, word, foreign) => {
  if (foreign) return NONE;
  const max = query.length >= 8 ? 2 : query.length >= 5 ? 1 : 0;
  if (max === 0 || word[0] !== query[0]) return NONE;
  // Le mot peut être en cours de frappe : on compare aussi à son début.
  const distance = Math.min(editDistance(query, word, max), word.length > query.length ? editDistance(query, word.slice(0, query.length), max) : max + 1);
  return distance <= max ? FUZZY + distance : NONE;
};

interface Term {
  text: string;
  words: string[];
  label: string;
  /** 0 : nom dans la langue de la page ; plus grand : synonyme, autre langue, latin. */
  weight: number;
  alias: boolean;
  foreign: boolean;
}

export interface DangerIndexEntry {
  item: DangerItem;
  terms: Term[];
}

export function buildIndex(items: readonly DangerItem[], locale: DangerLocale): DangerIndexEntry[] {
  const term = (label: string, weight: number, alias: boolean, foreign = false): Term => ({ text: words(label).join(' '), words: words(label), label, weight, alias, foreign });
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
  /** Le mot cherché est le nom, un synonyme ou un mot entier du nom de la fiche. */
  exact: boolean;
  /** Synonyme par lequel la fiche a été trouvée, quand son nom affiché ne le dit pas. */
  via?: string;
}

export interface DangerResults {
  matches: DangerMatch[];
  /** Vrai quand rien ne correspond vraiment : ce sont des propositions, pas une réponse. */
  approximate: boolean;
}

function scoreTerm(query: string, tokens: string[], term: Term, score: WordScore, every: boolean): number {
  if (term.text === query) return term.weight;
  let total = 0;
  let matched = 0;
  for (const token of tokens) {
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
  const text = words(query).join(' ');
  const tokens = significant(query);
  const found: DangerMatch[] = [];
  for (const { item, terms } of index) {
    let best: { score: number; term: Term } | null = null;
    for (const term of terms) {
      const value = scoreTerm(text, tokens, term, score, every);
      if (value !== NONE && (!best || value < best.score)) best = { score: value, term };
    }
    if (!best) continue;
    const wanted = best.term;
    const exact = wanted.text === text || (every && tokens.every((token) => wanted.words.some((word) => token === word || sameStem(token, word))));
    // « Trouvé avec « pomme » » n'apprend rien quand la fiche s'appelle déjà « Pomme ».
    const named = tokens.every((token) => terms[0].words.some((word) => word.startsWith(token) || sameStem(token, word)));
    found.push({ item, score: best.score, exact, ...(wanted.alias && !named ? { via: wanted.label } : {}) });
  }
  // « lirio » nomme le lis, mortel pour le chat, et l'iris : à égalité, la fiche la plus grave d'abord.
  return found.sort((a, b) => a.score - b.score || gravity(a.item) - gravity(b.item));
}

export function searchDangers(index: DangerIndexEntry[], query: string): DangerResults {
  if (words(query).join('').length < 2) return { matches: [], approximate: false };
  const strict = run(index, query, wordScore, true);
  if (strict.length > 0) return { matches: strict, approximate: false };
  const close = run(index, query, (a, b, foreign) => Math.min(wordScore(a, b, foreign), fuzzyScore(a, b, foreign)), true);
  if (close.length > 0) return { matches: close.slice(0, 8), approximate: true };
  // « feuilles de laurier du jardin » : à défaut de tous les mots, ceux qui comptent.
  const whole: WordScore = (a, b, foreign) => {
    const value = a.length >= 4 ? wordScore(a, b, foreign) : NONE;
    return value <= PREFIX ? value : NONE;
  };
  const partial = run(index, query, whole, false);
  return { matches: partial.slice(0, 8), approximate: true };
}
