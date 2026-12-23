import { CLUE_KINDS, type ClueKind, type Riddle } from './types';

/**
 * Début du nom latin, le reste masqué : « Ca••• p••••••• ». Deux lettres du genre, une de l'espèce ;
 * la sous-espèce est laissée de côté.
 */
export function maskLatin(scientificName: string): string {
  const [genus, species = ''] = scientificName.split(' ');
  const mask = (word: string, shown: number) =>
    word.slice(0, shown) + '•'.repeat(Math.max(0, word.length - shown));
  return `${mask(genus, 2)} ${mask(species, 1)}`.trim();
}

export type Clue =
  | { kind: Exclude<ClueKind, 'photo'>; text: string }
  | { kind: 'photo'; photo: Riddle['photo'] };

/** Les indices que cette énigme possède, dans l'ordre de révélation. */
export const clueKindsOf = ({ clues }: { clues?: Riddle['clues'] }): ClueKind[] =>
  CLUE_KINDS.filter((kind) => kind === 'latin' || kind === 'photo' || !clues || clues[kind] !== undefined);

/** Les `revealed` premiers indices, dans l'ordre de révélation. */
export function cluesOf(riddle: Riddle, revealed: number = CLUE_KINDS.length): Clue[] {
  return clueKindsOf(riddle)
    .slice(0, Math.max(0, revealed))
    .map((kind) => {
      if (kind === 'photo') return { kind, photo: riddle.photo };
      if (kind === 'latin') return { kind, text: maskLatin(riddle.scientificName) };
      return { kind, text: riddle.clues[kind]! };
    });
}
