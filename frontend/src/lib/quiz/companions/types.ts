import type { PhotoKey } from '@/content/photos';
import type { Difficulty, QuizImage } from '../types';

/** Groupe zoologique, au sens large, d'une question ou d'un animal. */
export type AnimalGroup = 'mammal' | 'bird' | 'reptile' | 'amphibian' | 'fish' | 'invertebrate';

/** Groupe entier pour lequel une question reste vraie, du plus large au plus précis. */
export type QuestionScope =
  | AnimalGroup
  | 'rodent'
  | 'parrot'
  | 'tortoise'
  | 'turtle'
  | 'lizard'
  | 'snake'
  | 'frog'
  | 'freshwater-fish';

export type CompanionTopic = 'needs' | 'behaviour' | 'food' | 'danger' | 'warning' | 'myth';

/** Page de l'app à ouvrir après la réponse. */
export type CompanionPage = 'species' | 'habitat' | 'dangers';

/** Question de la banque française, telle qu'elle est écrite dans `data/companions.json`. */
export interface CompanionQuestionSource {
  id: string;
  animal: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
  didYouKnow: string;
  difficulty: Difficulty;
  topic: CompanionTopic;
  /** Noms scientifiques auxquels la question s'applique, le principal d'abord. */
  species: string[];
  group: AnimalGroup;
  /** Groupe entier concerné, ou `null` si la question ne vaut que pour `species`. */
  scope: QuestionScope | null;
  page: CompanionPage;
  /** Photo créditée de `src/content/photos.ts`, ou `null` quand aucune ne montre l'animal. */
  photo: PhotoKey | null;
}

/** Photo d'une question, avec la phrase qui dit ce qu'elle montre. */
export type CompanionImage = QuizImage & { caption: string };

export type CompanionQuestion = CompanionQuestionSource & { category: 'companions'; image?: CompanionImage };
