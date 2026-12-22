/**
 * Déroulement d'une partie libre. La partie n'enregistre que des identifiants, l'ordre des réponses
 * et les choix : elle survit à un rechargement et se relit dans une autre langue.
 */
import type { ContentQuestion } from './content';
import type { AnsweredQuestion, QuizQuestion, QuizSettings } from './types';

/** Assez court pour une pause, assez long pour apprendre quelque chose. */
export const ROUND_LENGTH = 10;
export const BONUS_MS = 5_000;

export interface RoundItem {
  id: string;
  /** Rang affiché -> rang dans le contenu (0 : la bonne réponse). */
  order: number[];
}

export interface Round {
  settings: QuizSettings;
  items: RoundItem[];
  /** Rang affiché choisi, pour chaque question répondue. */
  answers: number[];
  phase: 'question' | 'feedback' | 'paused' | 'finished';
  /** Temps restant au dernier changement d'état ; null sans chronomètre. */
  remainingMs: number | null;
  /** Le temps s'est écoulé avant la réponse à la question courante. */
  timedOut?: boolean;
  /** Reprise des erreurs d'une partie : ne compte ni pour le record ni comme partie. */
  practice?: boolean;
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Tire les questions : celles jamais vues d'abord, puis les thèmes à tour de rôle pour qu'une partie
 * courte les traverse tous. Avec un chronomètre, toute la réserve du niveau est disponible.
 */
export function drawRound(bank: readonly ContentQuestion[], settings: QuizSettings, seen: ReadonlySet<string>, random: () => number = Math.random): Round {
  const pool = shuffle(bank.filter((question) => question.difficulty === settings.difficulty), random);
  pool.sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)));
  const themes = shuffle([...new Set(pool.map(({ theme }) => theme))], random).map((theme) => pool.filter((question) => question.theme === theme));
  const drawn: ContentQuestion[] = [];
  for (let rank = 0; drawn.length < pool.length; rank++) drawn.push(...themes.flatMap((theme) => theme[rank] ?? []));
  const length = settings.pace === 'free' ? ROUND_LENGTH : drawn.length;
  return startRound(drawn.slice(0, length).map(({ id }) => id), settings, random);
}

export function startRound(ids: readonly string[], settings: QuizSettings, random: () => number = Math.random): Round {
  if (!ids.length) throw new Error('Aucune question à ce niveau.');
  return {
    settings,
    items: ids.map((id) => ({ id, order: shuffle([0, 1, 2, 3], random) })),
    answers: [],
    // Au chronomètre, le temps ne part qu'au signal du joueur, questions chargées.
    phase: settings.pace === 'free' ? 'question' : 'paused',
    remainingMs: settings.pace === 'free' ? null : settings.pace * 1000,
  };
}

/** Les questions manquées, sans chronomètre. */
export function practiceRound(ids: readonly string[], settings: QuizSettings, random?: () => number): Round {
  return { ...startRound(ids, { ...settings, pace: 'free' }, random), practice: true };
}

/** Rang de la question affichée (la dernière répondue tant que son explication est ouverte). */
export const currentIndex = (round: Round): number => (round.phase === 'feedback' ? round.answers.length - 1 : round.answers.length);
export const isCorrect = (round: Round, index: number): boolean => round.items[index]?.order[round.answers[index]] === 0;
export const scoreOf = (round: Round): number => round.answers.filter((_, index) => isCorrect(round, index)).length;

export type RoundAction =
  | { type: 'answer'; selected: number; remainingMs: number | null }
  | { type: 'next' }
  | { type: 'pause'; remainingMs: number | null }
  | { type: 'resume' }
  | { type: 'timeout' };

export function reduceRound(round: Round, action: RoundAction): Round {
  switch (action.type) {
    case 'answer': {
      if (round.phase !== 'question' || !Number.isInteger(action.selected) || action.selected < 0 || action.selected > 3) return round;
      const answers = [...round.answers, action.selected];
      const good = round.items[round.answers.length].order[action.selected] === 0;
      return {
        ...round,
        answers,
        phase: 'feedback',
        remainingMs: round.remainingMs === null ? null : Math.max(0, action.remainingMs ?? round.remainingMs) + (good ? BONUS_MS : 0),
      };
    }
    case 'next':
      if (round.phase !== 'feedback') return round;
      return { ...round, phase: round.answers.length === round.items.length ? 'finished' : 'question' };
    case 'pause':
      return round.phase === 'question' ? { ...round, phase: 'paused', remainingMs: action.remainingMs ?? round.remainingMs } : round;
    case 'resume':
      return round.phase === 'paused' ? { ...round, phase: 'question' } : round;
    case 'timeout':
      return round.phase === 'question' && round.remainingMs !== null ? { ...round, phase: 'finished', remainingMs: 0, timedOut: true } : round;
  }
}

/** Question telle qu'affichée : réponses dans l'ordre de la partie. */
export function presentQuestion(question: ContentQuestion, order: readonly number[]): QuizQuestion & { answer: number } {
  return { ...question, options: order.map((index) => question.options[index]), answer: order.indexOf(0) };
}

export function answeredQuestions(round: Round, content: ReadonlyMap<string, ContentQuestion>): AnsweredQuestion[] {
  return round.answers.flatMap((selected, index) => {
    const { id, order } = round.items[index];
    const question = content.get(id);
    return question ? [{ question: presentQuestion(question, order), selected, correct: order[selected] === 0 }] : [];
  });
}
