import { dayNumber, drawOrder, loopIndex, seededRandom } from '../draw';
import type { RiddleData } from './types';

/**
 * Éditions du tirage quotidien. Une version de l'app déjà installée ne connaît pas les espèces
 * ajoutées plus tard : pour que l'énigme du jour reste la même pour tout le monde, on ajoute les
 * nouvelles espèces À LA FIN de `riddles.json`, puis une édition qui commence quand la mise à jour
 * est largement installée. On ne réordonne pas le fichier et on ne modifie pas une édition passée.
 */
export const DAILY_EDITIONS: readonly { from: string; count: number }[] = [
  { from: '2026-12-01', count: 110 },
];

const START = dayNumber(DAILY_EDITIONS[0].from)!;

export interface DailyRiddle<R> {
  /** Numéro affiché et partagé : 1 le premier jour. */
  number: number;
  riddle: R;
}

/** Énigme d'un jour local `AAAA-MM-JJ`, identique pour tous. `null` avant le premier jour ou si la date est invalide. */
export function dailyRiddle<R extends Pick<RiddleData, 'id' | 'group'>>(
  riddles: readonly R[],
  date: string,
): DailyRiddle<R> | null {
  const day = dayNumber(date);
  if (day === null || day < START || !riddles.length) return null;
  const edition = DAILY_EDITIONS.filter(({ from }) => dayNumber(from)! <= day).at(-1)!;
  const order = drawOrder(
    riddles.slice(0, edition.count),
    seededRandom(`qui-suis-je:${edition.from}`),
    ({ group }) => group,
  );
  return {
    number: day - START + 1,
    riddle: order[loopIndex(day - dayNumber(edition.from)!, order.length)],
  };
}

/** Partie libre : `count` énigmes différentes, sans celles de `exclude` (l'énigme du jour, les dernières jouées). */
export function freeRiddles<R extends Pick<RiddleData, 'id' | 'group'>>(
  riddles: readonly R[],
  count: number,
  {
    exclude = [],
    random = Math.random,
  }: { exclude?: readonly string[]; random?: () => number } = {},
): R[] {
  const fresh = riddles.filter(({ id }) => !exclude.includes(id));
  return drawOrder(fresh.length ? fresh : riddles, random, ({ group }) => group).slice(0, count);
}
