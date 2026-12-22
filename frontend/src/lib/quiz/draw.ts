/**
 * Tirages déterministes, sans serveur : la même graine donne le même ordre sur tous les appareils.
 * L'ordre produit est fixe et parcouru en boucle : n jours de suite donnent toujours n éléments différents.
 */

/** Hachage FNV-1a 32 bits d'un texte. */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Générateur mulberry32 : valeurs dans [0, 1[, identiques partout pour une même graine. */
export function seededRandom(seed: string): () => number {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Numéro du jour (depuis le 1er janvier 1970) d'une date locale `AAAA-MM-JJ` ; `null` si elle est invalide. */
export function dayNumber(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return Math.round(utc.getTime() / 86_400_000);
}

/** Position de `index` dans une boucle de `length`, y compris pour un index négatif. */
export const loopIndex = (index: number, length: number): number =>
  ((index % length) + length) % length;

/**
 * Mélange de `items` ; quand `kindOf` est fourni, deux voisins n'ont pas la même nature tant que
 * la composition de la liste le permet.
 */
export function drawOrder<T>(
  items: readonly T[],
  random: () => number,
  kindOf?: (item: T) => string,
): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  if (!kindOf) return pool;
  const left = new Map<string, number>();
  for (const item of pool) left.set(kindOf(item), (left.get(kindOf(item)) ?? 0) + 1);
  const order: T[] = [];
  let previous: string | null = null;
  while (pool.length) {
    // Une nature devenue majoritaire passe tout de suite, sinon elle finirait par se suivre elle-même.
    const urgent = [...left].find(([kind, count]) => kind !== previous && count * 2 > pool.length);
    let at = pool.findIndex((item) =>
      urgent ? kindOf(item) === urgent[0] : kindOf(item) !== previous,
    );
    if (at < 0) at = 0;
    const [item] = pool.splice(at, 1);
    previous = kindOf(item);
    left.set(previous, left.get(previous)! - 1);
    order.push(item);
  }
  return order;
}
