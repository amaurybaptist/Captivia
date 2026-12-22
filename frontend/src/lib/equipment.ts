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
