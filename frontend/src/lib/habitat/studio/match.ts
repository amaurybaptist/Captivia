import data from '@/content/habitat/match.json';

const MATCHES = data as string[][];

/**
 * Espèce de l'atelier d'habitat correspondant à un nom scientifique (auteur éventuel ignoré), ou
 * `undefined`. Module à part : les fiches et la page d'un animal ne chargent pas toutes les données.
 */
export function habitatSpeciesId(scientificName: string | null | undefined): string | undefined {
  const name = (scientificName ?? '').trim().toLowerCase();
  if (!name) return undefined;
  return MATCHES.find(([, ...names]) => names.some((n) => name === n.toLowerCase() || name.startsWith(`${n.toLowerCase()} `)))?.[0];
}
