import type { SilhouetteKind } from '@/components/ui';
import type { QuizAnimal, Theme } from '@/lib/quiz/types';

export const SILHOUETTE: Record<Theme, SilhouetteKind> = { birds: 'bird', reptiles: 'reptile', insects: 'invertebrate', fish: 'fish', mammals: 'mammal', unusual: 'other' };

/** Propriétés de `Figure` pour la photo d'un animal, crédit compris ; la silhouette prend le relais sans photo. */
export function photoOf({ image }: QuizAnimal, alt: string) {
  if (!image) return { alt };
  const { src, width, height, creator, licenseName, licenseUrl, sourcePage } = image;
  // Un recadrage couperait la tête ou la queue sur une photo en hauteur ou très allongée.
  const shape = width / height;
  return { src, alt, fit: shape < 1.1 || shape > 1.75 ? ('contain' as const) : ('cover' as const), credit: { author: creator, license: licenseName, licenseUrl, sourceUrl: sourcePage } };
}
