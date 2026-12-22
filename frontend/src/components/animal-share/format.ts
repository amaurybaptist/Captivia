import type { PublicContact, PublicSpecies } from '@/lib/api';
import { speciesGroupOf } from '@/lib/species';

type Translate = (key: string, values?: Record<string, string>) => string;

/** Accord des textes : « Perdu », « Perdue », ou une tournure neutre quand le sexe n'est pas connu. */
export function sexKey(sex: string | null | undefined): 'male' | 'female' | 'other' {
  return sex === 'male' || sex === 'female' ? sex : 'other';
}

/** Jour AAAA-MM-JJ écrit en toutes lettres, sans décalage de fuseau. */
export function formatDay(day: string, locale: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
  const date = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(date);
}

/** Animaux familiers les plus courants, reconnus à leur nom scientifique : clés de `animalPublic.kinds`. */
const KINDS: [RegExp, string][] = [
  [/^felis catus\b/i, 'cat'],
  [/^canis (lupus )?familiaris\b/i, 'dog'],
  [/^oryctolagus cuniculus\b/i, 'rabbit'],
  [/^mustela (putorius )?furo\b/i, 'ferret'],
  [/^cavia porcellus\b/i, 'guineaPig'],
  [/^mesocricetus auratus\b/i, 'hamster'],
  [/^psittacus erithacus\b/i, 'greyParrot'],
  [/^nymphicus hollandicus\b/i, 'cockatiel'],
  [/^melopsittacus undulatus\b/i, 'budgerigar'],
  [/^testudo\b/i, 'tortoise'],
  [/^equus caballus\b/i, 'horse'],
];

/**
 * Nom d'espèce lisible par un passant. Le catalogue nomme en français : ailleurs, le nom sourcé dans la
 * langue de la page, puis l'animal courant (« Katze »), sinon le groupe traduit (« Reptil »), jamais un nom français présenté comme traduit.
 */
export function speciesLabel(species: PublicSpecies | null | undefined, locale: string, t: Translate): string | null {
  if (!species) return null;
  if (locale === 'fr' && species.commonName) return species.commonName;
  const sourced = species.names?.[locale];
  if (sourced) return sourced;
  const kind = KINDS.find(([name]) => name.test(species.scientificName ?? ''))?.[1];
  if (kind) return t(`animalPublic.kinds.${kind}`);
  const group = speciesGroupOf({ category: species.category });
  return group ? t(`home.taxonomy.${group.gbifClass}`) : null;
}

/** Vrai si seul le groupe (« Reptil ») est connu : le nom scientifique précise alors l'animal. */
export function isGroupOnly(species: PublicSpecies | null | undefined, locale: string): boolean {
  return speciesLabel(species, locale, (key) => key)?.startsWith('home.taxonomy.') === true;
}

/** Lien d'appel : chiffres seulement, sans le « (0) » qui suit un indicatif (+33 (0)6…, 0033 (0)6…). */
export function phoneHref(scheme: 'tel' | 'sms', value: string): string {
  const number = value.trim().replace(/^00/, '+');
  const digits = (/^\(?\+/.test(number) ? number.replace(/\(0\)/, '') : number).replace(/[^\d+]/g, '');
  return `${scheme}:${digits}`;
}

const PHONE = /^\(?\+?[0-9(][0-9 ().\-/]{4,38}$/;
const EMAIL = /^[^\s@<>".]+(?:\.[^\s@<>".]+)*@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?:\p{L}{2,}|xn--[a-z0-9-]+)$/u;

/** Même règle que l'API : 6 à 16 chiffres et des séparateurs usuels, ou une adresse e-mail. */
export function isValidContact({ kind, value }: PublicContact): boolean {
  const contact = value.replace(/\s+/g, ' ').trim();
  if (kind === 'email') return contact.length <= 120 && EMAIL.test(contact);
  const phone = contact.replace(/[\u2010-\u2015\u2212]/g, '-');
  const digits = phone.replace(/\D/g, '').length;
  return PHONE.test(phone) && digits >= 6 && digits <= 16;
}
