import { silhouetteKindOf, type SilhouetteKind } from '@/components/ui/AnimalSilhouette';

/** Grande classe d'un animal : décide des événements de reproduction, de l'unité de poids et des relevés. */
export type AnimalClass = 'mammal' | 'bird' | 'reptile' | 'amphibian' | 'fish' | 'invertebrate' | 'other';

const CLASS_OF_KIND: Record<SilhouetteKind, AnimalClass> = {
  dog: 'mammal',
  cat: 'mammal',
  rabbit: 'mammal',
  horse: 'mammal',
  pig: 'mammal',
  ruminant: 'mammal',
  rodent: 'mammal',
  mammal: 'mammal',
  bird: 'bird',
  reptile: 'reptile',
  snake: 'reptile',
  turtle: 'reptile',
  amphibian: 'amphibian',
  salamander: 'amphibian',
  fish: 'fish',
  invertebrate: 'invertebrate',
  spider: 'invertebrate',
  scorpion: 'invertebrate',
  snail: 'invertebrate',
  other: 'other',
};

/**
 * Classe d'après la première valeur reconnue (classe GBIF, catégorie de la fiche). Distincte de la
 * silhouette : un chien et un cheval n'ont pas le même dessin, mais tous deux mettent bas.
 */
export function animalClassOf(...values: Array<string | null | undefined>): AnimalClass {
  return CLASS_OF_KIND[silhouetteKindOf(...values)];
}
