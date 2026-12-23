import { isEmail } from 'class-validator';

export interface PublicContact {
  kind: 'phone' | 'email';
  value: string;
}

/** Chiffres et séparateurs usuels d'un numéro : aucun caractère actif dans un lien `tel:`. */
const PHONE = /^\(?\+?[0-9(][0-9 ().\-/]{4,38}$/;

/** Espaces normalisés (un collage apporte des insécables) ; `null` si le contact est vide. */
export function normalizeContact(value: string): string | null {
  return value.replace(/\s+/g, ' ').trim() || null;
}

/**
 * Contact d'un avis de recherche, choisi par le propriétaire et rendu public : un numéro de
 * téléphone ou une adresse e-mail, rien d'autre (il devient un bouton « Appeler » ou « Écrire »).
 */
export function parsePublicContact(
  value: string | null | undefined,
): PublicContact | null {
  const contact = value ? normalizeContact(value) : null;
  if (!contact) return null;
  if (contact.includes('@')) {
    return isEmail(contact) ? { kind: 'email', value: contact } : null;
  }
  // Tirets typographiques d'un numéro collé.
  const phone = contact.replace(/[\u2010-\u2015\u2212]/g, '-');
  const digits = phone.replace(/\D/g, '').length;
  return PHONE.test(phone) && digits >= 6 && digits <= 16
    ? { kind: 'phone', value: phone }
    : null;
}
