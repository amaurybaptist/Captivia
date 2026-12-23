import { dayNumber, drawOrder, loopIndex, seededRandom } from '../draw';
import { isSameSpecies, scopesOf, type AnimalIdentity } from './species';
import type { CompanionQuestionSource } from './types';

export interface DailyAnimal extends AnimalIdentity {
  id: string | number;
}

/**
 * Questions qui concernent vraiment cet animal : celles de son espèce, plus celles qui valent pour
 * tout son groupe. À défaut, une liste vide : une question sur le lapin n'est jamais posée au
 * propriétaire d'un cheval sous prétexte que les deux sont des mammifères.
 */
export function questionsForAnimal<Q extends CompanionQuestionSource>(
  bank: readonly Q[],
  animal: AnimalIdentity,
): Q[] {
  const scopes = scopesOf(animal);
  return bank.filter(
    ({ species, scope }) =>
      species.some((name) => isSameSpecies(animal.scientificName, name)) ||
      (scope !== null && scopes.includes(scope)),
  );
}

/** Rang `index` dans l'ordre propre à `seed` : une boucle, donc aucune répétition avant épuisement. */
function pick<Q extends CompanionQuestionSource>(
  pool: readonly Q[],
  seed: string,
  index: number,
): Q {
  const sorted = [...pool].sort((a, b) => (a.id < b.id ? -1 : 1));
  const order = drawOrder(sorted, seededRandom(`question-du-jour:${seed}`), ({ topic }) => topic);
  return order[loopIndex(index, order.length)];
}

/**
 * Question du jour d'un animal. `date` est le jour local de l'utilisateur (`localDayKey(new Date())`).
 * Même date, même animal, même banque : même question. Aucune répétition tant que toutes les
 * questions de l'animal n'ont pas été posées. `null` quand aucune question ne le concerne.
 */
export function dailyQuestion<Q extends CompanionQuestionSource>(
  bank: readonly Q[],
  animal: DailyAnimal,
  date: string,
): Q | null {
  const day = dayNumber(date);
  const pool = questionsForAnimal(bank, animal);
  return day === null || !pool.length ? null : pick(pool, String(animal.id), day);
}

/**
 * Une seule question par jour quand on a plusieurs animaux : chacun son tour. Deux animaux de la même
 * espèce se partagent la même série, pour ne pas reposer au second la question vue avec le premier.
 */
export function dailyQuestionForAnimals<Q extends CompanionQuestionSource, A extends DailyAnimal>(
  bank: readonly Q[],
  animals: readonly A[],
  date: string,
): { animal: A; question: Q } | null {
  const day = dayNumber(date);
  if (day === null) return null;
  const known = [...animals]
    .sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1))
    .map((animal) => {
      const pool = questionsForAnimal(bank, animal);
      return { animal, pool, series: pool.map(({ id }) => id).join() };
    })
    .filter(({ pool }) => pool.length);
  if (!known.length) return null;
  const today = known[loopIndex(day, known.length)];
  const peers = known.filter(({ series }) => series === today.series);
  const turn = Math.floor(day / known.length) * peers.length + peers.indexOf(today);
  const seed = peers.map(({ animal }) => animal.id).join('+');
  return { animal: today.animal, question: pick(today.pool, seed, turn) };
}
