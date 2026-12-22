import type { QuizLocale } from '../types';
import type { Riddle } from './types';

/**
 * `correct` : c'est l'animal. `close` : bonne piste mais nom trop large (« hamster » pour le hamster
 * russe), à signaler sans compter d'erreur. `wrong` : autre animal ou nom inconnu. `empty` : rien à lire.
 */
export type Verdict = 'correct' | 'close' | 'wrong' | 'empty';

const ARTICLES: Record<QuizLocale, RegExp> = {
  fr: /^(?:(?:c est|je suis|tu es|vous etes) )?(?:(?:le|la|les|l|un|une|des|du) )?/,
  en: /^(?:(?:it s|it is|i am|you are) )?(?:(?:the|an|a) )?/,
  de: /^(?:(?:es ist|ich bin|du bist|sie sind) )?(?:(?:der|die|das|den|dem|ein|eine|einen|einem) )?/,
  es: /^(?:(?:es|soy|eres) )?(?:(?:el|la|los|las|un|una|unos|unas) )?/,
  it: /^(?:(?:e|sono|sei) )?(?:(?:il|lo|la|l|i|gli|le|un|uno|una) )?/,
  pt: /^(?:(?:e|sou|es) )?(?:(?:o|a|os|as|um|uma|uns|umas) )?/,
};

/** Mots de liaison sans valeur pour reconnaître un animal (« cochon d'Inde », « porcellino d'India »). */
const LINKS: Record<QuizLocale, ReadonlySet<string>> = {
  fr: new Set(['d', 'de', 'du', 'des', 'a', 'au', 'aux', 'la', 'le', 'les', 'l', 'en']),
  en: new Set(['the', 'of', 's']),
  de: new Set(['der', 'die', 'das', 'von']),
  es: new Set(['de', 'del', 'la', 'el', 'los', 'las']),
  it: new Set([
    'd',
    'di',
    'del',
    'della',
    'dell',
    'dei',
    'delle',
    'il',
    'la',
    'dal',
    'dalla',
    'dai',
    'a',
  ]),
  pt: new Set(['da', 'de', 'do', 'das', 'dos', 'o', 'a']),
};

const IRREGULAR: Partial<Record<QuizLocale, Record<string, string>>> = {
  fr: { chevaux: 'cheval', oiseaux: 'oiseau' },
  en: { mice: 'mouse', geese: 'goose', wolves: 'wolf' },
};

/** Forme commune du singulier et du pluriel ; elle ne sert qu'à comparer, jamais à afficher. */
function stem(word: string, locale: QuizLocale): string {
  const known = IRREGULAR[locale]?.[word];
  if (known) return known;
  if (word.length < 4) return word;
  switch (locale) {
    case 'fr':
      return word.replace(/(?:s|x)$/, '');
    case 'en':
      return word
        .replace(/ies$/, 'y')
        .replace(/(sh|ch|x|ss)es$/, '$1')
        .replace(/([^s])s$/, '$1');
    case 'de':
      return word
        .replace(/([ao])e/g, '$1')
        .replace(/([^aeq])ue/g, '$1u')
        .replace(/(?:en|er|es|e|n|s)$/, '');
    case 'es':
      return word
        .replace(/ces$/, 'z')
        .replace(/([^aeiou])es$/, '$1')
        .replace(/s$/, '')
        .replace(/([^aeiou])e$/, '$1');
    case 'it':
      return word.replace(/h?[aeio]+$/, '');
    case 'pt':
      return word
        .replace(/(?:oes|aes|aos)$/, 'ao')
        .replace(/ns$/, 'm')
        .replace(/([aou])is$/, '$1l')
        .replace(/eis$/, 'il')
        .replace(/([rz])es$/, '$1')
        .replace(/s$/, '');
  }
}

/** Minuscules, sans accents, ponctuation ni espaces multiples. */
export function normalizeAnswer(value: string): string {
  return value
    .replace(/ß/g, 'ss')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Clé de comparaison : sans article ni mots de liaison, au singulier, en un seul mot. */
export function answerKey(value: string, locale: QuizLocale): string {
  const plain = normalizeAnswer(value);
  const bare = plain.replace(ARTICLES[locale], '').trim() || plain;
  const words = bare.split(' ');
  const kept = words.filter((word) => !LINKS[locale].has(word));
  return (kept.length ? kept : words).map((word) => stem(word, locale)).join('');
}

/** Distance d'édition (Damerau-Levenshtein restreinte) ; s'arrête à `limit` + 1. */
export function editDistance(a: string, b: string, limit = 2): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return Math.min(rows[a.length][b.length], limit + 1);
}

/** Fautes de frappe admises selon la longueur du nom. */
const tolerance = (key: string) => (key.length >= 10 ? 2 : key.length >= 6 ? 1 : 0);

const latinKey = (value: string) => normalizeAnswer(value).replace(/ /g, '');

function closest(key: string, names: readonly string[]): number {
  return Math.min(
    3,
    ...names.map((name) => {
      const allowed = tolerance(name);
      const distance = editDistance(key, name, allowed);
      return distance <= allowed ? distance : 3;
    }),
  );
}

interface Keys {
  locale: QuizLocale;
  names: string[];
  latin: string[];
  broad: string[];
}
const prepared = new WeakMap<Riddle, Keys>();

/** Clés d'une énigme, calculées une fois : chaque réponse est comparée à toutes les espèces. */
function keysOf(riddle: Riddle, locale: QuizLocale): Keys {
  const known = prepared.get(riddle);
  if (known?.locale === locale) return known;
  const keys: Keys = {
    locale,
    names: [riddle.name, ...riddle.aliases].map((name) => answerKey(name, locale)),
    // « Mustela putorius furo » se reconnaît aussi à ses deux premiers mots.
    latin: [riddle.scientificName, ...riddle.synonyms]
      .flatMap((name) => [name, name.split(' ').slice(0, 2).join(' ')])
      .map(latinKey),
    broad: riddle.broad.map((name) => answerKey(name, locale)),
  };
  prepared.set(riddle, keys);
  return keys;
}

/**
 * Compare une réponse à l'énigme en cours. `riddles` est la liste complète : une faute de frappe ne
 * fait jamais gagner quand ce qui est écrit ressemble autant, ou davantage, à un autre animal du jeu.
 */
export function checkAnswer(
  input: string,
  riddle: Riddle,
  riddles: readonly Riddle[],
  locale: QuizLocale,
): Verdict {
  const key = answerKey(input, locale);
  const latin = latinKey(input);
  if (!key) return 'empty';

  const score = (candidate: Riddle) => {
    const { names, latin: latinNames } = keysOf(candidate, locale);
    return Math.min(closest(key, names), closest(latin, latinNames));
  };
  const mine = score(riddle);
  if (mine === 0) return 'correct';

  const { broad } = keysOf(riddle, locale);
  const genus = latinKey(riddle.scientificName.split(' ')[0]);
  if (broad.includes(key) || latin === genus) return 'close';
  const nearBroad = closest(key, broad) < 3;
  if (mine === 3 && !nearBroad) return 'wrong';

  const others = Math.min(
    ...riddles.map((other) => (other.id === riddle.id ? 3 : score(other))),
    3,
  );
  if (mine < others) return 'correct';
  return others > 0 && nearBroad ? 'close' : 'wrong';
}
