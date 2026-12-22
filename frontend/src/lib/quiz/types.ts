export const THEMES = ['birds', 'reptiles', 'insects', 'fish', 'mammals', 'unusual'] as const;
export type Theme = (typeof THEMES)[number];
/** « Comprendre son animal » : en partie libre seulement, le serveur des parties classées ne le connaît pas. */
export const COMPANIONS = 'companions';
export type QuizTheme = Theme | typeof COMPANIONS;
export type ThemeChoice = QuizTheme | 'all';

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Sans limite de temps, ou durée de départ du chronomètre en secondes. */
export const PACES = ['free', 30, 60, 90] as const;
export type Pace = (typeof PACES)[number];

export type Game = 'questions' | 'photos';
export type QuizLocale = 'fr' | 'en' | 'es' | 'de' | 'it' | 'pt';

export interface QuizSettings {
  game: Game;
  theme: ThemeChoice;
  difficulty: Difficulty;
  pace: Pace;
}

export interface QuizImage {
  src: string;
  width: number;
  height: number;
  title: string;
  creator: string;
  licenseName: string;
  licenseUrl: string;
  sourcePage: string;
}

/** Animal du quiz : nom courant dans la langue et pages où vérifier ou lire davantage. */
export interface QuizAnimal {
  taxon: string;
  name: string;
  /** Fiche de l'espèce dans Captivia. */
  sheetId: number | null;
  wikipediaUrl: string;
  /** Compte rendu d'Animal Diversity Web (université du Michigan), en anglais. */
  adwUrl: string | null;
  image: QuizImage | null;
}

/** Une question telle qu'affichée. `answer` et l'explication restent inconnues avant la réponse d'une partie classée. */
export interface QuizQuestion {
  id: string;
  theme: QuizTheme;
  prompt: string;
  options: string[];
  answer: number | null;
  explanation: string;
  animal: QuizAnimal;
  companion?: CompanionExtra;
}

/** Ce qu'une question « Comprendre son animal » ajoute à la correction. */
export interface CompanionExtra {
  didYouKnow: string;
  /** Page de l'app à ouvrir ensuite, déjà résolue ; `null` quand il n'y en a pas. */
  href: string | null;
  /** Groupe zoologique, pour la silhouette sans photo. */
  group: 'mammal' | 'bird' | 'reptile' | 'amphibian' | 'fish' | 'invertebrate';
  /** Ce que montre la photo. */
  caption: string | null;
  /** La question vaut pour tout un groupe : aucun nom latin n'y a sa place. */
  wholeGroup: boolean;
}

export interface AnsweredQuestion {
  question: QuizQuestion & { answer: number };
  selected: number;
  correct: boolean;
}
