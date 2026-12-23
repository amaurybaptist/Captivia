/** Groupes d'animaux de la page « Est-ce dangereux pour lui ? », sans les données (chargé par les fiches). */

/** Ordre d'affichage. `amphibian` n'a aucune donnée sourcée : la page le dit et appelle à la prudence. */
export const DANGER_GROUPS = ['dog', 'cat', 'rabbit', 'rodent', 'ferret', 'horse', 'bird', 'reptile', 'amphibian', 'fish', 'invertebrate'] as const;
/** `other` : animal hors de ces groupes (chèvre, hérisson…), pour lequel rien n'est sourcé. */
export type DangerGroup = (typeof DANGER_GROUPS)[number] | 'other';

export function isDangerGroup(value: string | null | undefined): value is DangerGroup {
  return value === 'other' || (DANGER_GROUPS as readonly string[]).includes(value ?? '');
}

/**
 * `/dangers`, avec les groupes choisis et, s'il y a lieu, les mots cherchés (`q`) ou une fiche précise (`fiche`,
 * identifiant commun aux six langues). Séparés : « bamboo » cherché montre aussi le bambou toxique, la fiche `bamboo` non.
 */
export function dangersPath(groups?: DangerGroup | readonly DangerGroup[] | null, query?: string, entry?: string): string {
  const chosen = typeof groups === 'string' ? [groups] : (groups ?? []);
  const params = [entry ? `fiche=${entry}` : '', query ? `q=${encodeURIComponent(query)}` : '', chosen.length > 0 ? `groupe=${chosen.join(',')}` : ''].filter(Boolean);
  return params.length > 0 ? `/dangers?${params.join('&')}` : '/dangers';
}

/** Groupes d'une adresse partagée ; les valeurs inconnues sont ignorées. */
export function parseGroups(value: string | null | undefined): DangerGroup[] {
  return [...new Set((value ?? '').split(',').filter(isDangerGroup))];
}

export interface DangerSpecies {
  scientificName?: string | null;
  canonicalName?: string | null;
  class?: string | null;
  order?: string | null;
  family?: string | null;
  profile?: { category?: string | null; subcategory?: string | null; scientificName?: string | null } | null;
}

const BY_CATEGORY: Record<string, DangerGroup> = {
  oiseau: 'bird', reptile: 'reptile', amphibien: 'amphibian', poisson: 'fish', insecte: 'invertebrate', arachnide: 'invertebrate',
};
const BY_CLASS: Record<string, DangerGroup> = {
  aves: 'bird', amphibia: 'amphibian',
  reptilia: 'reptile', squamata: 'reptile', testudines: 'reptile', crocodylia: 'reptile', sphenodontia: 'reptile',
  actinopterygii: 'fish', teleostei: 'fish', chondrichthyes: 'fish', elasmobranchii: 'fish', sarcopterygii: 'fish',
  insecta: 'invertebrate', arachnida: 'invertebrate', malacostraca: 'invertebrate', crustacea: 'invertebrate', gastropoda: 'invertebrate',
  diplopoda: 'invertebrate', chilopoda: 'invertebrate', bivalvia: 'invertebrate', cephalopoda: 'invertebrate',
};
const RODENTS = /^(cavia|cricetulus|mesocricetus|phodopus|meriones|mus|rattus|chinchilla|octodon|acomys|pachyuromys|dolichotis|sciurus|tamias|pteromys)\b/;

/**
 * Groupe d'une espèce. Un mammifère proche mais différent (âne, vison, lièvre) reste « autre » : les sources
 * parlent du cheval, du furet et du lapin domestique, pas de leurs cousins.
 */
export function dangerGroupOf(species: DangerSpecies | null | undefined): DangerGroup | null {
  if (!species) return null;
  const { profile } = species;
  const name = (profile?.scientificName || species.canonicalName || species.scientificName || '').trim().toLowerCase();
  if (/^canis (lupus familiaris|familiaris)(?:\s|$)/.test(name)) return 'dog';
  if (/^felis (catus|silvestris catus)(?:\s|$)/.test(name)) return 'cat';
  if (/^oryctolagus cuniculus(?:\s|$)/.test(name)) return 'rabbit';
  if (/^mustela (putorius furo|furo)(?:\s|$)/.test(name)) return 'ferret';
  if (/^equus (ferus caballus|caballus)(?:\s|$)/.test(name)) return 'horse';
  if (RODENTS.test(name) || species.order?.toLowerCase() === 'rodentia' || /^rongeur/i.test(profile?.subcategory ?? '')) return 'rodent';
  const known = BY_CATEGORY[profile?.category?.toLowerCase() ?? ''] ?? BY_CLASS[species.class?.toLowerCase() ?? ''];
  if (known) return known;
  return name || species.class || profile?.category ? 'other' : null;
}
