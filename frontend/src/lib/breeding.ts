/** Reproduction : événements proposés et comptés selon la classe, partagés par la fiche et le carnet imprimé. */
import type { SilhouetteKind } from '@/components/ui/AnimalSilhouette';
import type { BreedingEventType } from './api';

/**
 * Un mammifère porte ses petits, un oiseau pond et couve ; reptiles, poissons, amphibiens et
 * invertébrés pondent le plus souvent, mais un boa ou un guppy met bas : la ponte vient en tête, la
 * gestation reste proposée. Classe inconnue : tout est proposé.
 */
const MAMMAL_EVENTS: BreedingEventType[] = ['heat', 'mating', 'pregnancy', 'birth', 'weaning'];
const BIRD_EVENTS: BreedingEventType[] = ['mating', 'laying', 'incubation', 'hatching', 'weaning'];
const MIXED_EVENTS: BreedingEventType[] = ['mating', 'laying', 'incubation', 'hatching', 'pregnancy', 'birth'];
const ALL_EVENTS: BreedingEventType[] = ['heat', 'mating', 'laying', 'incubation', 'hatching', 'pregnancy', 'birth', 'weaning'];

export function breedingEventsFor(kind: SilhouetteKind): BreedingEventType[] {
  if (kind === 'mammal') return MAMMAL_EVENTS;
  if (kind === 'bird') return BIRD_EVENTS;
  return kind === 'other' ? ALL_EVENTS : MIXED_EVENTS;
}

/** « Saillie » se dit d'un mammifère ; un python et un geai s'accouplent. */
export function breedingEventKey(type: BreedingEventType, kind: SilhouetteKind): string {
  return type === 'mating' && kind !== 'mammal' ? 'animals.breeding.matingOther' : `animals.breeding.${type}`;
}

/** Ce que l'on compte à cet événement ; rien pour une chaleur ou un accouplement. */
export type BreedingCount = 'eggs' | 'hatched' | 'offspring';
export const COUNTED_EVENTS: Partial<Record<BreedingEventType, BreedingCount>> = {
  laying: 'eggs',
  incubation: 'eggs',
  hatching: 'hatched',
  birth: 'offspring',
  weaning: 'offspring',
};
export const breedingCounted = (type: BreedingEventType): BreedingCount => COUNTED_EVENTS[type] ?? 'offspring';
