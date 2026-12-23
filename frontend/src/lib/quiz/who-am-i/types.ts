import type { PhotoKey } from '@/content/photos';
import type { AnimalGroup } from '../companions/types';

/** Ordre de révélation : du plus large au plus précis, la photo en dernier. */
export const CLUE_KINDS = [
  'habitat',
  'size',
  'lifespan',
  'behaviour',
  'feature',
  'latin',
  'photo',
] as const;
export type ClueKind = (typeof CLUE_KINDS)[number];
/** Indices rédigés dans chaque langue ; le nom latin masqué est calculé et la photo est créditée. */
export type WrittenClueKind = Exclude<ClueKind, 'latin' | 'photo'>;

type Range = [min: number, max: number];

/** Partie commune à toutes les langues (`riddles.json`). */
export interface RiddleData {
  id: string;
  scientificName: string;
  /** Autres noms scientifiques acceptés comme réponse. */
  synonyms: string[];
  /** Fiche de l'espèce dans l'app. */
  speciesId: number;
  group: AnimalGroup;
  photo: PhotoKey;
  facts: {
    lengthCm: Range | null;
    heightCm: Range | null;
    weightG: Range | null;
    lifespanYears: Range;
    social: 'solitary' | 'pair' | 'group' | 'variable' | null;
    active: 'day' | 'night' | 'twilight' | 'variable' | null;
    diet: 'herbivore' | 'carnivore' | 'omnivore' | 'insectivore' | null;
  };
}

/** Partie rédigée (`texts/<langue>.json`). */
export interface RiddleText {
  name: string;
  /** Autres noms courants qui désignent bien cette espèce. */
  aliases: string[];
  /** Noms trop larges mais sur la bonne piste (« hamster » pour le hamster russe). */
  broad: string[];
  /** La longévité manque quand les sources et la fiche se contredisent : l'indice est retiré. */
  clues: Record<Exclude<WrittenClueKind, 'lifespan'>, string> & { lifespan?: string };
}

export type Riddle = RiddleData & RiddleText;
