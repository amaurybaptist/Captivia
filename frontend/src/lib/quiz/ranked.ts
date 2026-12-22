/** Parties classées et classement : le serveur choisit les questions, corrige et compte. */
import { ApiError, getApiBase, request } from '@/lib/api';
import type { Difficulty, QuizLocale, Theme } from './types';

export interface RankedQuestion {
  id: string;
  category: Theme;
  prompt: string;
  options: string[];
}
export interface RankedAnswer extends RankedQuestion {
  taxon: string;
  selected: number;
  answer: number;
  correct: boolean;
  explanation: string;
}
export interface RankedRun {
  id: string;
  difficulty: Difficulty;
  total: number;
  score: number;
  completed: boolean;
  minAnswerMs: number;
  answers: RankedAnswer[];
  question: RankedQuestion | null;
}
export interface RankedOutcome {
  score: number;
  completed: boolean;
  answer: RankedAnswer;
  question: RankedQuestion | null;
}
export interface LeaderboardEntry {
  rank: number;
  code: string;
  score: number;
  total: number;
}
export interface Leaderboard {
  entries: LeaderboardEntry[];
  totalPlayers: number;
}
export interface MyRank {
  code: string;
  best: { rank: number; score: number; total: number } | null;
}

const call = <T>(path: string, token?: string, body?: object) =>
  request<T>(`${getApiBase()}/quiz/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

export const startRankedRun = (difficulty: Difficulty, locale: QuizLocale, token: string) => call<RankedRun>('runs', token, { difficulty, locale });

/** Partie ouverte, ou à défaut celle terminée depuis moins de deux heures (`finished`). */
export const currentRankedRun = async (locale: QuizLocale, token: string): Promise<{ run: RankedRun | null; finished: RankedRun | null }> => {
  const { run = null, finished = null } = await call<{ run?: RankedRun | null; finished?: RankedRun | null }>(`runs/current?locale=${locale}`, token);
  return { run, finished };
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Le serveur refuse une réponse plus rapide qu'une lecture : le client patiente au lieu d'afficher une erreur. */
export async function submitRankedAnswer(
  run: Pick<RankedRun, 'id' | 'minAnswerMs'>,
  input: { questionId: string; selected: number; locale: QuizLocale; shownForMs: number },
  token: string,
): Promise<RankedOutcome> {
  const { questionId, selected, locale, shownForMs } = input;
  const send = () => call<RankedOutcome>(`runs/${encodeURIComponent(run.id)}/answers`, token, { questionId, selected, locale });
  if (shownForMs < run.minAnswerMs) await wait(run.minAnswerMs - shownForMs);
  try {
    return await send();
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'QUIZ_TOO_FAST') throw error;
    await wait(run.minAnswerMs);
    return send();
  }
}

export async function loadLeaderboard(difficulty: Difficulty): Promise<Leaderboard> {
  const board = await call<Leaderboard>(`leaderboard?difficulty=${difficulty}`);
  // Une API plus ancienne que le site ne donne pas de code : classement indisponible, plutôt qu'une page en panne.
  if (board.entries.some(({ code }) => !code)) throw new Error('Classement sans code de joueur.');
  return board;
}
export const loadMyRank = (difficulty: Difficulty, token: string) => call<MyRank>(`leaderboard/me?difficulty=${difficulty}`, token);

/** Animaux des noms de joueur ; l'ordre est figé, le modifier renommerait tout le monde. */
export const PLAYER_ANIMALS = [
  'otter', 'hedgehog', 'owl', 'fox', 'badger', 'squirrel', 'seahorse', 'turtle', 'heron', 'swallow', 'beaver', 'dolphin',
  'hare', 'kingfisher', 'ladybird', 'dragonfly', 'lizard', 'frog', 'crow', 'deer', 'salmon', 'bee', 'whale', 'butterfly',
] as const;

/** « Loutre 4F2A » : l'animal se traduit, le code reste le même dans toutes les langues. */
export function playerName(code: string, animalName: (animal: (typeof PLAYER_ANIMALS)[number]) => string): string {
  const rank = Number.parseInt(code.slice(0, 4), 16);
  const animal = PLAYER_ANIMALS[Number.isNaN(rank) ? 0 : rank % PLAYER_ANIMALS.length];
  return `${animalName(animal)} ${code.slice(4, 8)}`;
}
