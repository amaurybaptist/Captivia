/**
 * Identifiant choisi par l'appareil pour ce qu'il crée : le même envoi répété (réseau lent, double appui,
 * « Rétablir ») retrouve la même ligne côté API.
 */
export function newId(): string {
  // `randomUUID` n'existe que sur une page sécurisée ; l'aperçu local sur téléphone ne l'est pas.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** Envoi en cours de confirmation : son identifiant, et l'heure du premier essai. */
export interface Draft {
  id: string;
  since: number;
}

const RETRY_MS = 10 * 60_000;

/**
 * Identifiant d'un envoi. Après une réponse perdue, un nouvel essai garde le même : pas de doublon.
 * Passé dix minutes, c'est une autre saisie : elle ne doit pas remplacer la première.
 */
export function draftFor(previous: Draft | null, now = Date.now()): Draft {
  return previous && now - previous.since < RETRY_MS ? previous : { id: newId(), since: now };
}
