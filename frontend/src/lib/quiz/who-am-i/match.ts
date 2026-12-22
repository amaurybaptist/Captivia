import type { QuizLocale } from '../types';
import type { AnimalGroup } from '../companions/types';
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

/** Noms de groupe : jamais une erreur quand ils sont justes (« poisson » pour le guppy). */
const GROUPS: Record<QuizLocale, Record<AnimalGroup, readonly string[]>> = {
  fr: {
    mammal: ['mammifère'],
    bird: ['oiseau'],
    reptile: ['reptile'],
    amphibian: ['amphibien', 'batracien'],
    fish: ['poisson'],
    invertebrate: ['invertébré'],
  },
  en: {
    mammal: ['mammal'],
    bird: ['bird'],
    reptile: ['reptile'],
    amphibian: ['amphibian'],
    fish: ['fish'],
    invertebrate: ['invertebrate'],
  },
  de: {
    mammal: ['Säugetier'],
    bird: ['Vogel'],
    reptile: ['Reptil', 'Kriechtier'],
    amphibian: ['Amphibie', 'Lurch'],
    fish: ['Fisch'],
    invertebrate: ['wirbelloses Tier', 'Wirbelloser'],
  },
  es: {
    mammal: ['mamífero'],
    bird: ['ave', 'pájaro'],
    reptile: ['reptil'],
    amphibian: ['anfibio'],
    fish: ['pez'],
    invertebrate: ['invertebrado'],
  },
  it: {
    mammal: ['mammifero'],
    bird: ['uccello'],
    reptile: ['rettile'],
    amphibian: ['anfibio'],
    fish: ['pesce'],
    invertebrate: ['invertebrato'],
  },
  pt: {
    mammal: ['mamífero'],
    bird: ['ave', 'pássaro'],
    reptile: ['réptil'],
    amphibian: ['anfíbio'],
    fish: ['peixe'],
    invertebrate: ['invertebrado'],
  },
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

/** Fautes d'oreille courantes : lettres doublées ou non, « y » pour « i », « th » pour « t ». */
const sound = (word: string) =>
  word
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/y/g, 'i')
    .replace(/([a-z])\1+/g, '$1');

/** Mots utiles à la comparaison : sans article ni mots de liaison, au singulier. */
function answerWords(value: string, locale: QuizLocale): string[] {
  const plain = normalizeAnswer(value);
  const bare = plain.replace(ARTICLES[locale], '').trim() || plain;
  const words = bare.split(' ');
  const kept = words.filter((word) => !LINKS[locale].has(word));
  return (kept.length ? kept : words).map((word) => sound(stem(word, locale)));
}

/** Clé de comparaison, en un seul mot : « cochon dinde » vaut « cochon d'Inde ». */
export const answerKey = (value: string, locale: QuizLocale): string =>
  answerWords(value, locale).join('');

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

/** Le nom du genre ouvre la réponse (« cygne blanc ») ou, en anglais et en allemand, la termine. */
function headed(words: readonly string[], heads: readonly string[], locale: QuizLocale): boolean {
  const last = locale === 'en' || locale === 'de';
  const parts = words
    .slice(1)
    .map((_, index) => (last ? words.slice(index + 1) : words.slice(0, index + 1)).join(''));
  return heads.some(
    (head) =>
      parts.includes(head) ||
      // « Zwerghamster » : l'allemand soude les mots.
      (locale === 'de' && head.length >= 4 && words.join('').endsWith(head)),
  );
}

interface Keys {
  locale: QuizLocale;
  names: string[];
  latin: string[];
  /** Noms trop larges, puis ceux du groupe entier. */
  broad: string[];
  group: string[];
}
const prepared = new WeakMap<Riddle, Keys>();

/** Clés d'une énigme, calculées une fois : chaque réponse est comparée à toutes les espèces. */
function keysOf(riddle: Riddle, locale: QuizLocale): Keys {
  const known = prepared.get(riddle);
  if (known?.locale === locale) return known;
  const toKeys = (names: readonly string[]) => names.map((name) => answerKey(name, locale));
  const keys: Keys = {
    locale,
    names: toKeys([riddle.name, ...riddle.aliases]),
    // « Mustela putorius furo » se reconnaît aussi à ses deux premiers mots.
    latin: [riddle.scientificName, ...riddle.synonyms]
      .flatMap((name) => [name, name.split(' ').slice(0, 2).join(' ')])
      .map(latinKey),
    broad: toKeys(riddle.broad),
    group: toKeys(GROUPS[locale][riddle.group]),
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
  const words = answerWords(input, locale);
  const key = words.join('');
  const latin = latinKey(input);
  if (!key) return 'empty';

  const score = (candidate: Riddle) => {
    const { names, latin: latinNames, group } = keysOf(candidate, locale);
    // « poisson néon » vaut « néon », pour un poisson seulement.
    const bare = words.filter((word) => !group.includes(word)).join('');
    return Math.min(
      closest(key, names),
      closest(latin, latinNames),
      bare && bare !== key && names.includes(bare) ? 0 : 3,
    );
  };
  let mine = score(riddle);
  if (mine === 0) return 'correct';

  const { names, broad, group } = keysOf(riddle, locale);
  const genus = latinKey(riddle.scientificName.split(' ')[0]);
  if (broad.includes(key) || group.includes(key) || latin === genus) return 'close';

  const isHeaded = headed(words, broad, locale);
  // Le genre est juste : la tolérance ne porte plus que sur le reste, sans quoi « corydoras poivré »
  // passerait pour « corydoras cuivré ».
  if (isHeaded && mine < 3) {
    const rests = broad
      .filter((head) => key.startsWith(head) || key.endsWith(head))
      .flatMap((head) => {
        const cut = (value: string) =>
          key.startsWith(head) ? value.slice(head.length) : value.slice(0, -head.length);
        const same = (value: string) =>
          key.startsWith(head) ? value.startsWith(head) : value.endsWith(head);
        return names.filter(same).map((name) => [cut(key), cut(name)] as const);
      });
    if (
      rests.length &&
      rests.every(([a, b]) => editDistance(a, b) > (b.length >= 9 ? 2 : b.length >= 4 ? 1 : 0))
    )
      mine = 3;
  }
  const near = isHeaded || closest(key, [...broad, ...group]) < 3;
  if (mine === 3 && !near) return 'wrong';

  const others = Math.min(
    ...riddles.map((other) => (other.id === riddle.id ? 3 : score(other))),
    3,
  );
  if (mine < others) return 'correct';
  return others > 0 && near ? 'close' : 'wrong';
}
