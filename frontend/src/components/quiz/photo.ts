import type { SilhouetteKind } from '@/components/ui';
import type { CompanionExtra, QuizAnimal, QuizQuestion, Theme } from '@/lib/quiz/types';

export const SILHOUETTE: Record<Theme, SilhouetteKind> = { birds: 'bird', reptiles: 'reptile', insects: 'invertebrate', fish: 'fish', mammals: 'mammal', unusual: 'other' };

const GROUP_SILHOUETTE: Record<CompanionExtra['group'], SilhouetteKind> = { mammal: 'mammal', bird: 'bird', reptile: 'reptile', amphibian: 'other', fish: 'fish', invertebrate: 'invertebrate' };
export const silhouetteOf = ({ theme, companion }: QuizQuestion): SilhouetteKind =>
  companion ? GROUP_SILHOUETTE[companion.group] : SILHOUETTE[theme as Theme];

/** Propriétés de `Figure` pour la photo d'un animal, crédit compris ; la silhouette prend le relais sans photo. */
export function photoOf({ image }: QuizAnimal, alt: string) {
  if (!image) return { alt };
  const { src, width, height, creator, licenseName, licenseUrl, sourcePage } = image;
  // Un recadrage couperait la tête ou la queue sur une photo en hauteur ou très allongée.
  const shape = width / height;
  return { src, alt, fit: shape < 1.1 || shape > 1.75 ? ('contain' as const) : ('cover' as const), credit: { author: creator, license: licenseName, licenseUrl, sourceUrl: sourcePage } };
}
