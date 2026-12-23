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

/** Envoi en cours de confirmation : son identifiant, l'heure du premier essai et ce qu'il portait. */
export interface Draft {
  id: string;
  since: number;
  content?: string;
  /** La liste relue le contient : il est enregistré, une autre saisie ne doit plus le remplacer. */
  stored?: boolean;
}

const RETRY_MS = 10 * 60_000;

/**
 * Identifiant d'un envoi. Après une réponse perdue, un nouvel essai garde le même : pas de doublon.
 * `content` : la même saisie renvoyée est toujours le même envoi. Autre contenu, ou contenu inconnu : la
 * correction d'un envoi manqué garde l'identifiant dix minutes ; ensuite c'est une autre saisie.
 */
export function draftFor(previous: Draft | null, content?: string, now = Date.now()): Draft {
  const same = content !== undefined && previous?.content === content;
  if (previous && (same || (!previous.stored && now - previous.since < RETRY_MS))) return { ...previous, content };
  return { id: newId(), since: now, content };
}
