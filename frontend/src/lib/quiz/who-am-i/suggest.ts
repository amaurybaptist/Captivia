import { normalizeAnswer } from './match';
import type { Riddle } from './types';

export const MAX_SUGGESTIONS = 6;

/**
 * Noms proposés pendant la saisie, tirés de toutes les espèces du jeu : la liste aide à écrire sans
 * rien dire de l'énigme en cours. Début du nom d'abord, puis début d'un mot, puis le reste.
 */
export function suggestNames(riddles: readonly Riddle[], input: string): string[] {
  const typed = normalizeAnswer(input);
  if (typed.length < 2) return [];
  const rank = (name: string) => {
    const plain = normalizeAnswer(name);
    return plain.startsWith(typed) ? 0 : ` ${plain}`.includes(` ${typed}`) ? 1 : plain.includes(typed) ? 2 : 3;
  };
  return riddles
    .map(({ name, aliases }) => ({ name, rank: Math.min(rank(name), ...aliases.map((alias) => rank(alias) + 0.5)) }))
    .filter((entry) => entry.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
    .slice(0, MAX_SUGGESTIONS)
    .map((entry) => entry.name);
}
