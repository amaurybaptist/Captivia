import {
  LINKS_MIN_ACCOUNT_AGE_DAYS,
  MEDIA_ALT_MAX_LENGTH,
} from './community.constants';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Détection des liens dans un texte libre (anti-spam des comptes récents) : schémas (`https://`),
 * `www.`, `mailto:` / `tel:`, noms de domaine nus (`exemple.com`, `promo.shop/x`) et les façons
 * courantes de les maquiller (« promo[.]com », « promo (point) com », « bit ly/abc »). Les nombres
 * décimaux (« 1.5 kg ») et les abréviations (« ex. », « etc. ») ne sont pas des liens.
 */
const SCHEME = /\b(?:https?|ftp):\/\/\S+/i;
const WWW = /\bwww\.[^\s.]+\.\S+/i;
const MAILTO = /\b(?:mailto|tel):\S+/i;
/** Point écrit entre crochets ou parenthèses : « promo[.]com », « promo (dot) com ». */
const DISGUISED_DOT =
  /\s*[[({]\s*(?:\.|dot|point|punkt|punto|ponto)\s*[\])}]\s*/gi;
/** Raccourcisseurs dont le point est remplacé par une espace : « bit ly/abc ». */
const SPACED_SHORTENER =
  /\b(?:bit|cutt|ow|rebrand|tiny|t|is|goo|rb|shorturl)[ \t]+(?:ly|cc|co|gd|gl|gy|at)\/\S+/i;

/** Extensions qui ne commencent jamais une phrase. */
const PLAIN_TLDS =
  'com|net|org|biz|fr|ch|eu|pt|nl|uk|io|ly|gg|tv|xyz|ru|cn|tk|ml|ga|cf|gq|cc|sh|gl|pl|br|mx|pw|su|ws|dk';
/** Extensions qui sont aussi des mots : « Il mange bien.De rien » n'est pas un lien. */
const WORD_TLDS =
  'info|be|lu|ca|de|es|it|us|co|me|app|dev|site|online|shop|store|link|click|top|live|pet|vet|dog|farm|blog|page|space|website|club|vip|bet|casino|market|sale|deals|promo';
const BARE_DOMAIN = new RegExp(
  `\\b[a-z0-9][a-z0-9-]{0,62}(?:\\.[a-z0-9-]{1,63})*\\.(${PLAIN_TLDS}|${WORD_TLDS})\\b(\\/\\S*)?`,
  'gi',
);
const WORD_TLD = new RegExp(`^(?:${WORD_TLDS})$`, 'i');
/** Majuscule puis minuscules : début de phrase collé au point précédent (« Il va bien.Me voilà »). */
const SENTENCE_START = /^[A-Z][a-z]+$/;

/** Caractères sans aucun tracé : espaces, invisibles Unicode, remplisseurs braille et hangul. */
const INVISIBLE =
  /[\s\p{Default_Ignorable_Code_Point}\p{Cc}\u2800\u3164\uFFA0]/gu;
const IGNORABLE = /\p{Default_Ignorable_Code_Point}/gu;

/** Faux pour un texte qui n'afficherait rien (espaces, U+200B, U+2800…). Le texte n'est pas modifié. */
export function hasVisibleText(text: string): boolean {
  return visibleLength(text) > 0;
}

/** Nombre de caractères visibles, espaces non compris. */
export function visibleLength(text: string): number {
  return Array.from(text.replace(INVISIBLE, '')).length;
}

function containsBareDomain(text: string): boolean {
  for (const [, tld, path] of text.matchAll(BARE_DOMAIN)) {
    if (!path && WORD_TLD.test(tld) && SENTENCE_START.test(tld)) continue;
    return true;
  }
  return false;
}

export function containsLink(text: string): boolean {
  const t = text
    .normalize('NFKC')
    .replace(IGNORABLE, '')
    .replace(DISGUISED_DOT, '.');
  return (
    SCHEME.test(t) ||
    WWW.test(t) ||
    MAILTO.test(t) ||
    SPACED_SHORTENER.test(t) ||
    containsBareDomain(t)
  );
}

/** Vrai si le compte a moins de LINKS_MIN_ACCOUNT_AGE_DAYS jours (liens interdits). */
export function isNewAccount(createdAt: Date, now: Date = new Date()): boolean {
  return (
    now.getTime() - createdAt.getTime() < LINKS_MIN_ACCOUNT_AGE_DAYS * DAY_MS
  );
}

/** Caractère de contrôle à retirer (tout sauf tabulation et saut de ligne). */
function isStrippedControl(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code < 0x20 && code !== 0x09 && code !== 0x0a) || code === 0x7f;
}

/**
 * Texte normalisé avant stockage : NFC, fins de ligne unifiées, caractères de contrôle retirés,
 * espaces de bord retirés. Le texte reste brut : le client l'affiche en texte, jamais en HTML.
 */
export function cleanText(text: string | null | undefined): string {
  return Array.from((text ?? '').normalize('NFC').replace(/\r\n?/g, '\n'))
    .filter((ch) => !isStrippedControl(ch))
    .join('')
    .trim();
}

/**
 * Texte d'une seule ligne (présentation d'un profil) : nettoyé comme les autres textes
 * (`cleanText`), tronqué à `max` caractères ; null s'il est vide ou n'affiche rien.
 */
export function cleanLine(
  text: string | null | undefined,
  max: number,
): string | null {
  const line = Array.from(cleanText(text).replace(/\s+/g, ' '))
    .slice(0, max)
    .join('')
    .trim();
  return hasVisibleText(line) ? line : null;
}

/** Texte alternatif d'une image. */
export function cleanAlt(text: string | null | undefined): string | null {
  return cleanLine(text, MEDIA_ALT_MAX_LENGTH);
}

/** Prisma transmet `%`, `_` et `\` tels quels à ILIKE : sans échappement, « __ » trouverait tout. */
export function literal(term: string): string {
  return term.replace(/[\\%_]/g, '\\$&');
}
