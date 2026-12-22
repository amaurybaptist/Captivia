'use client';

import dynamic from 'next/dynamic';
import { identityOf, type IdentifiableSpecies } from '@/lib/habitat/readings/identity';
import { habitatSpeciesId } from '@/lib/habitat/studio/match';
import { silhouetteKindOf } from '@/components/ui';

export interface HabitatReadingsCardProps {
  animalId: string;
  /** Fiche de l'espèce ; `null` tant qu'elle n'est pas chargée. */
  species: IdentifiableSpecies | null | undefined;
  /** Animal archivé : ses relevés se consultent, sans invitation à en ajouter. */
  readOnly?: boolean;
}

/** Plages et contenu de la carte, chargés pour les seuls animaux concernés. */
const Content = dynamic(() => import('./HabitatReadingsCardContent'), { ssr: false });

/**
 * « Paramètres de vie » dans la fiche d'un animal : derniers relevés et accès à la page. Rien pour un
 * mammifère ou un oiseau, ni tant que l'espèce n'est pas connue.
 */
export default function HabitatReadingsCard({ animalId, species, readOnly }: HabitatReadingsCardProps) {
  if (!species) return null;
  const { scientificName, animalClass } = identityOf(species);
  const group = silhouetteKindOf(animalClass);
  if (!habitatSpeciesId(scientificName) && (group === 'mammal' || group === 'bird')) return null;
  return <Content key={animalId} animalId={animalId} scientificName={scientificName} animalClass={animalClass} readOnly={readOnly} />;
}
