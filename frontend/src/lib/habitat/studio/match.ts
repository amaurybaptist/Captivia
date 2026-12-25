import others from '@/content/habitat/catalog-match.json';
import data from '@/content/habitat/match.json';

const MATCHES = data as string[][];
const CATALOG = others as string[][];

/**
 * Espèce à guide détaillé de l'atelier correspondant à un nom scientifique (auteur éventuel ignoré), ou
 * `undefined`. Module à part : les fiches et la page d'un animal ne chargent pas toutes les données.
 */
export function habitatSpeciesId(scientificName: string | null | undefined): string | undefined {
  return find(MATCHES, scientificName);
}

/** Toute espèce que l'atelier sait dessiner, y compris sans guide détaillé : pour les liens vers `/habitat`. */
export function studioSpeciesId(scientificName: string | null | undefined): string | undefined {
  return habitatSpeciesId(scientificName) ?? find(CATALOG, scientificName);
}

function find(list: string[][], scientificName: string | null | undefined): string | undefined {
  const raw = (scientificName ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return undefined;
  return list.find(([, ...names]) => names.some((n) => sameSpecies(raw, n)))?.[0];
}

/**
 * Même espèce : le nom seul, suivi de son auteur (« (Blyth, 1854) », « d'Orbigny »…) ou de la sous-espèce type
 * (« guttata guttata »). Un autre mot en minuscules désigne un autre taxon, un « × » un hybride.
 */
function sameSpecies(raw: string, known: string): boolean {
  if (raw.toLowerCase() === known.toLowerCase()) return true;
  if (!raw.toLowerCase().startsWith(`${known.toLowerCase()} `)) return false;
  const epithet = known.split(' ').at(-1)!;
  let rest = raw.slice(known.length).trim();
  if (rest.toLowerCase().split(' ')[0] === epithet.toLowerCase()) rest = rest.slice(epithet.length).trim();
  return rest === '' || (/^(\(|\p{Lu}|(?:de|da|du|la|le|van|von|zu)\s|d['’])/u.test(rest) && !/^X\s|×/.test(rest));
}
