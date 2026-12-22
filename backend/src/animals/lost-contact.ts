import { isEmail } from 'class-validator';

export interface PublicContact {
  kind: 'phone' | 'email';
  value: string;
}

/** Chiffres et séparateurs usuels d'un numéro : aucun caractère actif dans un lien `tel:`. */
const PHONE = /^[+(]?[0-9(][0-9 ().\-/]{4,38}$/;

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
  const digits = contact.replace(/\D/g, '').length;
  return PHONE.test(contact) && digits >= 6 && digits <= 16
    ? { kind: 'phone', value: contact }
    : null;
}
