import type { SilhouetteKind } from '@/components/ui/AnimalSilhouette';

/** Endroit où vit un animal : décide du décor et de la teinte de ses écrans. */
export type Place = 'dog' | 'cat' | 'desert' | 'water' | 'garden' | 'aviary';

const PLACE_OF_KIND: Record<SilhouetteKind, Place> = {
  dog: 'dog',
  cat: 'cat',
  rabbit: 'garden',
  horse: 'garden',
  pig: 'garden',
  ruminant: 'garden',
  rodent: 'cat',
  mammal: 'cat',
  bird: 'aviary',
  reptile: 'desert',
  snake: 'desert',
  turtle: 'garden',
  amphibian: 'garden',
  salamander: 'garden',
  fish: 'water',
  invertebrate: 'garden',
  spider: 'desert',
  scorpion: 'desert',
  snail: 'garden',
  other: 'garden',
};

export const placeOf = (kind: SilhouetteKind): Place => PLACE_OF_KIND[kind];

/** Milieu d'un habitat de l'atelier : l'eau, le sec des espèces de sol, la verdure de celles qui grimpent ou vivent dehors, la volière. */
export function placeOfHabitat({ group, layout }: { group: string; layout: string }): Place {
  if (layout === 'freshwater' || layout === 'marine' || layout === 'paludarium' || layout === 'pond') return 'water';
  if (layout === 'enclosure') return 'garden';
  if (group === 'bird' || layout === 'aviary') return 'aviary';
  if (group === 'mammal') return 'cat';
  return layout === 'burrowing' || (group === 'reptile' && layout === 'terrestrial') ? 'desert' : 'garden';
}

/** Décor du jour et de la nuit (`public/images/places`, voir CREDITS.md) : le soir, chien et chat sont au salon. */
export const PLACE_IMAGES: Record<Place, { day: string; night: string }> = {
  dog: { day: 'dog-day', night: 'home-night' },
  cat: { day: 'cat-day', night: 'home-night' },
  desert: { day: 'desert-day', night: 'desert-night' },
  water: { day: 'water-day', night: 'water-night' },
  garden: { day: 'garden-day', night: 'garden-night' },
  aviary: { day: 'aviary-day', night: 'aviary-night' },
};
