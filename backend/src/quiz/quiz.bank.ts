import * as data from './data/ranked.json';

export const QUIZ_LOCALES = ['fr', 'en', 'es', 'de', 'it', 'pt'] as const;
export type QuizLocale = (typeof QUIZ_LOCALES)[number];

export const QUIZ_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type QuizDifficulty = (typeof QUIZ_DIFFICULTIES)[number];

export const QUIZ_CATEGORIES = [
  'birds',
  'reptiles',
  'insects',
  'fish',
  'mammals',
  'unusual',
] as const;
export type QuizCategory = (typeof QUIZ_CATEGORIES)[number];

export interface RankedText {
  prompt: string;
  /** La bonne réponse est toujours la première ; l'ordre montré au joueur est mélangé par partie. */
  options: string[];
  explanation: string;
}

export interface RankedQuestion {
  id: string;
  category: QuizCategory;
  difficulty: QuizDifficulty;
  /** Nom scientifique : le client en tire la photo créditée et le nom courant. */
  taxon: string;
  text: Record<QuizLocale, RankedText>;
}

/**
 * Questions des parties classées, dans les six langues. Elles ne figurent PAS dans le site ni dans
 * l'app : la réponse n'est donnée qu'une fois le choix du joueur enregistré.
 */
export const RANKED_BANK = data as unknown as RankedQuestion[];

const BY_ID = new Map(RANKED_BANK.map((question) => [question.id, question]));

export function rankedQuestion(id: string): RankedQuestion | undefined {
  return BY_ID.get(id);
}
