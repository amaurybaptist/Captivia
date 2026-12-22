import type { QuizLocale } from './types';

/** Module à part : la page des crédits, rendue par le serveur, ne doit pas charger le moteur du quiz. */
export const QUIZ_LOCALES: readonly QuizLocale[] = ['fr', 'en', 'es', 'de', 'it', 'pt'];
export const quizLocale = (value: string): QuizLocale => (QUIZ_LOCALES.includes(value as QuizLocale) ? (value as QuizLocale) : 'fr');
