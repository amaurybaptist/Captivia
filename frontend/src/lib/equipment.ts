import { petEquipment } from '@/content/pet-equipment';
import { habitatSpeciesId } from '@/lib/habitat/studio/match';

/** Libellés de logement déduits du seul type d'habitat (« Enclos adapté à l'espèce »). */
const HOUSING_KEYS = new Set(['terrarium', 'vivarium', 'aquarium', 'aquaterrarium', 'cage', 'aviary', 'enclosure', 'pond']);

/**
 * Matériel qui apprend quelque chose. Une liste réduite au logement générique est tenue pour vide :
 * la section « Habitat » de la fiche dit déjà mieux ce qu'il faut (surface, chaleur, aménagement).
 */
export function usefulEquipment<T extends { labelKey?: string }>(items: readonly T[] | null | undefined): readonly T[] {
  const list = items ?? [];
  return list.some((item) => !item.labelKey || !HOUSING_KEYS.has(item.labelKey)) ? list : [];
}

/** Une liste de matériel à montrer : celle de l'atelier, celle de `content/pet-equipment.ts` ou celle du serveur. */
export const hasEquipment = (items: readonly { labelKey?: string }[] | null | undefined, latin: string | null | undefined): boolean =>
  Boolean(habitatSpeciesId(latin) || petEquipment(latin)) || usefulEquipment(items).length > 0;
