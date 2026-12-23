import { latinName, type SpeciesSheet } from '@/lib/today';

/** Fiche d'espèce telle que l'API la renvoie, réduite à ce qui situe un animal. */
export type IdentifiableSpecies = SpeciesSheet & { phylum?: string | null; profile?: { category?: string | null } | null };

/**
 * Nom scientifique (sans l'auteur) et classe d'une espèce. GBIF ne donne plus de classe aux poissons osseux : un
 * chordé sans classe ni fiche Captivia en est un.
 */
export function identityOf(species: IdentifiableSpecies | null | undefined): { scientificName?: string; animalClass?: string } {
  if (!species) return {};
  return {
    // `canonicalName` d'une fiche Captivia est son nom français : seul `scientificName` identifie l'espèce.
    // Un hybride garde son nom entier : réduit à deux mots, il passerait pour l'espèce pure.
    scientificName: species.scientificName?.includes('×') ? species.scientificName : latinName({ scientificName: species.scientificName }),
    animalClass: species.class || species.profile?.category || (species.phylum === 'Chordata' ? 'fish' : undefined),
  };
}
