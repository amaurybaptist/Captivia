import { HANDLE_MAX_LENGTH, HANDLE_MIN_LENGTH } from './community.constants';

/**
 * Pseudo public : normalisation, format et mots réservés.
 *
 * Normalisation : NFKC (les variantes pleine chasse « ａｄｍｉｎ » deviennent ASCII), espaces de
 * bord retirés, « @ » initial ignoré. Le pseudo garde sa casse à l'affichage ; l'unicité porte sur
 * la clé en minuscules (`handleKey`, index unique + CHECK SQL).
 */
export const HANDLE_PATTERN = new RegExp(
  `^[A-Za-z0-9_.]{${HANDLE_MIN_LENGTH},${HANDLE_MAX_LENGTH}}$`,
);

/**
 * Mots réservés : comparés au « squelette » du pseudo (voir `handleSkeleton` : minuscules, sans
 * « _ » ni « . », leet-speak et sosies ramenés à une lettre — « m0derateur » → « moderateur »,
 * « Captlvia » → « captivia »), et à ce même squelette calculé sans les chiffres (« Admin_01 » →
 * « admin »). Les racines de `RESERVED_FRAGMENTS` sont refusées où qu'elles apparaissent
 * (« captivia_officiel », « le.moderateur »…) pour empêcher l'usurpation de l'équipe.
 */
export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  'abuse',
  'aide',
  'anonymous',
  'anonyme',
  'api',
  'bot',
  'communaute',
  'community',
  'contact',
  'dpo',
  'equipe',
  'help',
  'info',
  'legal',
  'me',
  'moi',
  'null',
  'official',
  'officiel',
  'privacy',
  'root',
  'security',
  'securite',
  'staff',
  'support',
  'system',
  'systeme',
  'team',
  'undefined',
  'veterinaire',
  'vet',
  'webmaster',
  'www',
]);

export const RESERVED_FRAGMENTS: readonly string[] = [
  'admin',
  'captivia',
  'moderat',
  'operat',
  // Titre de vétérinaire : aucun moyen de le vérifier, et un conseil de santé en tire son poids.
  'veterinair',
  'veterinar',
  'tierarzt',
  'tieraerzt',
];

/**
 * Mots comparés à chaque morceau du pseudo (« _ », « . » et majuscules internes le découpent) :
 * courts ou présents dans des mots ordinaires (« pute » dans « computer », « nique » dans
 * « clinique »), ils ne sont jamais cherchés à l'intérieur d'un mot.
 */
const RESERVED_WORDS: readonly string[] = [
  'veto',
  'vet',
  'vets',
  'drvet',
  'drveto',
];

const OFFENSIVE_WORDS: readonly string[] = [
  // Français
  'conne',
  'fdp',
  'gouine',
  'merde',
  'negre',
  'negresse',
  'nique',
  'niquer',
  'pute',
  'putes',
  'putain',
  'salaud',
  'salope',
  'salopes',
  'violeur',
  // Anglais
  'bitch',
  'chink',
  'cunt',
  'fuck',
  'fucker',
  'gook',
  'nigga',
  'rapist',
  'shit',
  'slut',
  'whore',
  // Allemand
  'arsch',
  'fotze',
  'heil',
  'hure',
  'schlampe',
  'scheisse',
  // Espagnol, italien, portugais
  'buceta',
  'cabron',
  'cazzo',
  'foda',
  'fodase',
  'frocio',
  'maricon',
  'merda',
  'mierda',
  'puta',
  'putas',
  'puto',
  'viado',
  // Haine et violence
  'daesh',
  'kkk',
  'nazi',
  'nazis',
];

/** Racines longues et sans ambiguïté : refusées où qu'elles apparaissent. */
const OFFENSIVE_FRAGMENTS: readonly string[] = [
  'arschloch',
  'bougnoul',
  'caralho',
  'connard',
  'connasse',
  'encule',
  'enculer',
  'faggot',
  'filsdepute',
  'gilipollas',
  'heilhitler',
  'hijadeputa',
  'hijodeputa',
  'hitler',
  'hurensohn',
  'motherfuck',
  'neonazi',
  'nigger',
  'niquetamere',
  'niquetarace',
  'pedofil',
  'pedophil',
  'porcodio',
  'puttana',
  'siegheil',
  'stronzo',
  'tafiole',
  'tarlouze',
  'vaffanculo',
  'wichser',
  'zoofil',
  'zoophil',
];

/**
 * Sosies : chiffres et lettres qui imitent une autre lettre (leet-speak). « l » et « i » sont
 * confondus (polices sans empattement), « rn » imite « m ».
 */
const LOOKALIKES: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '2': 'z',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '6': 'g',
  '7': 't',
  '8': 'b',
  '9': 'g',
  l: 'i',
};

/** Squelette de comparaison aux mots réservés (jamais stocké : la clé reste `handleKey`). */
export function handleSkeleton(value: string): string {
  return value
    .toLowerCase()
    .replace(/[._]/g, '')
    .replace(/rn/g, 'm')
    .replace(/[0-9l]/g, (c) => LOOKALIKES[c] ?? c);
}

const RESERVED_SKELETONS: ReadonlySet<string> = new Set(
  [...RESERVED_HANDLES].map(handleSkeleton),
);
const RESERVED_FRAGMENT_SKELETONS: readonly string[] =
  RESERVED_FRAGMENTS.map(handleSkeleton);

const RESERVED_WORD_SKELETONS = new Set(RESERVED_WORDS.map(handleSkeleton));
const OFFENSIVE_WORD_SKELETONS = new Set(OFFENSIVE_WORDS.map(handleSkeleton));
const OFFENSIVE_FRAGMENT_SKELETONS = OFFENSIVE_FRAGMENTS.map(handleSkeleton);

/** Squelettes d'un texte, avec ses chiffres lus comme des lettres, puis sans eux. */
function skeletons(value: string): string[] {
  return [handleSkeleton(value), handleSkeleton(value.replace(/[0-9]/g, ''))];
}

/** Morceaux d'un pseudo : « NiqueTout_33 » → « Nique », « Tout », « 33 ». */
function words(handle: string): string[] {
  return handle.split(/[._]+|(?<=[a-z])(?=[A-Z])/).filter(Boolean);
}

/** Vrai si le pseudo imite un mot réservé (avec ou sans ses chiffres). */
export function isReservedHandle(handle: string): boolean {
  return (
    skeletons(handle).some(
      (v) =>
        RESERVED_SKELETONS.has(v) ||
        RESERVED_FRAGMENT_SKELETONS.some((f) => v.includes(f)),
    ) ||
    words(handle).some((w) =>
      skeletons(w).some((v) => RESERVED_WORD_SKELETONS.has(v)),
    )
  );
}

/** Vrai si le pseudo contient une insulte ou un appel à la haine (six langues de l'application). */
export function isOffensiveHandle(handle: string): boolean {
  return (
    skeletons(handle).some((v) =>
      OFFENSIVE_FRAGMENT_SKELETONS.some((f) => v.includes(f)),
    ) ||
    [handle.replace(/[._]/g, ''), ...words(handle)].some((w) =>
      skeletons(w).some((v) => OFFENSIVE_WORD_SKELETONS.has(v)),
    )
  );
}

export type HandleCheck =
  | { ok: true; handle: string; key: string }
  | { ok: false; reason: 'invalid' | 'reserved' | 'offensive' };

export function normalizeHandle(raw: string): string {
  return raw.normalize('NFKC').trim().replace(/^@/, '');
}

export function handleKey(handle: string): string {
  return normalizeHandle(handle).toLowerCase();
}

export function checkHandle(raw: unknown): HandleCheck {
  if (typeof raw !== 'string') return { ok: false, reason: 'invalid' };
  const handle = normalizeHandle(raw);
  if (
    !HANDLE_PATTERN.test(handle) ||
    /^[._]|[._]$/.test(handle) ||
    /[._]{2}/.test(handle) ||
    /^[0-9._]+$/.test(handle)
  ) {
    return { ok: false, reason: 'invalid' };
  }
  const key = handle.toLowerCase();
  if (isReservedHandle(handle)) return { ok: false, reason: 'reserved' };
  if (isOffensiveHandle(handle)) return { ok: false, reason: 'offensive' };
  return { ok: true, handle, key };
}
