import type { QuizLocale } from '../types';
import { clueKindsOf } from './clues';
import { answerKey, checkAnswer, type Verdict } from './match';
import { CLUE_KINDS, type Riddle } from './types';

export const TOTAL_CLUES = CLUE_KINDS.length;

export interface Guess {
  text: string;
  verdict: Exclude<Verdict, 'empty'>;
}

export interface Round {
  riddleId: string;
  /** Nombre d'indices visibles, 1 au départ. */
  revealed: number;
  guesses: Guess[];
  status: 'playing' | 'found' | 'lost';
  /** Nombre d'indices de cette énigme, quand elle en a moins que les autres. */
  total?: number;
}

export const totalOf = (round: Round): number => round.total ?? TOTAL_CLUES;

export function startRound(riddle: Pick<Riddle, 'id'> & Partial<Pick<Riddle, 'clues'>>): Round {
  const total = clueKindsOf(riddle).length;
  return { riddleId: riddle.id, revealed: 1, guesses: [], status: 'playing', ...(total < TOTAL_CLUES ? { total } : {}) };
}

/** Indice suivant, à la demande. Sans effet quand la photo est déjà là. */
export function revealNext(round: Round): Round {
  return round.status === 'playing' && round.revealed < totalOf(round)
    ? { ...round, revealed: round.revealed + 1 }
    : round;
}

/**
 * Propose un animal. Une erreur ouvre l'indice suivant ; devant la photo, elle termine la partie.
 * Un nom trop large, une réponse vide ou déjà essayée ne coûtent rien.
 */
export function guess(
  round: Round,
  input: string,
  riddle: Riddle,
  riddles: readonly Riddle[],
  locale: QuizLocale,
): Round {
  if (round.status !== 'playing' || round.riddleId !== riddle.id) return round;
  const verdict = checkAnswer(input, riddle, riddles, locale);
  if (verdict === 'empty') return round;
  const text = input.trim();
  if (round.guesses.some((past) => answerKey(past.text, locale) === answerKey(text, locale)))
    return round;
  const next: Round = { ...round, guesses: [...round.guesses, { text, verdict }] };
  if (verdict === 'correct') return { ...next, status: 'found' };
  if (verdict === 'close') return next;
  return round.revealed < totalOf(round) ? revealNext(next) : { ...next, status: 'lost' };
}

export const giveUp = (round: Round): Round =>
  round.status === 'playing' ? { ...round, status: 'lost' } : round;

export type Rank = 'expert' | 'sharp' | 'good' | 'photo' | 'missed';

export interface Result {
  found: boolean;
  /** Indices vus, photo comprise. */
  clues: number;
  /** De 7 (dès le premier indice) à 1 (devant la photo) ; 0 si l'animal n'a pas été trouvé. */
  points: number;
  rank: Rank;
  /** Comme `Round.total`. */
  total?: number;
}

/** Résultat d'une partie terminée, `null` tant qu'elle est en cours. */
export function resultOf(round: Round): Result | null {
  if (round.status === 'playing') return null;
  const found = round.status === 'found';
  const clues = round.revealed;
  const rank: Rank = !found
    ? 'missed'
    : clues <= 2
      ? 'expert'
      : clues <= 4
        ? 'sharp'
        : clues < totalOf(round)
          ? 'good'
          : 'photo';
  return { found, clues, points: found ? totalOf(round) + 1 - clues : 0, rank, ...(round.total ? { total: round.total } : {}) };
}
