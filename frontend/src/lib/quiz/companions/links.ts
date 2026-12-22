import { speciesPath } from '@/lib/platform';
import matches from '@/content/habitat/match.json';
import { isSameSpecies } from './species';
import type { CompanionQuestionSource } from './types';

/** Identifiants GBIF des fiches vers lesquelles les questions renvoient. */
export const SPECIES_IDS: Record<string, number> = {
  'Ambystoma mexicanum': 5209105,
  'Amphiprion ocellaris': 5301256,
  'Betta splendens': 5300016,
  'Canis familiaris': 5287871,
  'Carassius auratus': 5210786,
  'Cavia porcellus': 5281775,
  'Correlophus ciliatus': 104073224,
  'Corydoras aeneus': 2342606,
  'Dendrobates tinctorius': 104015330,
  'Eublepharis macularius': 5221172,
  'Felis catus': 5281802,
  'Gallus gallus domesticus': 5228265,
  'Melopsittacus undulatus': 5347054,
  'Mesocricetus auratus': 5289046,
  'Mustela putorius furo': 5282447,
  'Nymphicus hollandicus': 5347189,
  'Oryctolagus cuniculus': 5283399,
  'Pantherophis guttatus': 2488955,
  'Paracheirodon innesi': 5299984,
  'Poecilia reticulata': 5300156,
  'Pogona vitticeps': 2465641,
  'Psittacus erithacus': 5345889,
  'Python regius': 7587934,
  'Ranoidea caerulea': 2427694,
  'Rattus norvegicus domesticus': 5289003,
  'Testudo hermanni': 2441454,
  'Trachemys scripta elegans': 551789,
  'Xenopus laevis': 104040409,
};

/** Espèce de l'atelier d'habitat correspondante, ou `null` si l'atelier ne la propose pas. */
export function studioSpeciesId(scientificName: string): string | null {
  const entry = matches.find(([, ...names]) =>
    names.some(
      (name) => isSameSpecies(name, scientificName) || isSameSpecies(scientificName, name),
    ),
  );
  return entry?.[0] ?? null;
}

/**
 * Chemin de la page à proposer après la réponse. `animal` permet d'ouvrir la fiche de l'animal du
 * joueur plutôt que celle de l'espèce principale ; `dangersPath` est l'adresse de la page des dangers
 * de la maison quand elle existe, sinon la question mène à la fiche.
 */
export function companionPath(
  question: Pick<CompanionQuestionSource, 'species' | 'page'>,
  {
    animal,
    dangersPath,
  }: {
    animal?: { speciesId?: number | string | null; scientificName?: string | null };
    dangersPath?: string;
  } = {},
): string | null {
  const latin = animal?.scientificName ?? question.species[0];
  if (question.page === 'dangers' && dangersPath) return dangersPath;
  if (question.page === 'habitat') {
    const studio = studioSpeciesId(latin);
    if (studio) return `/habitat?espece=${studio}`;
  }
  const id = animal?.speciesId ?? SPECIES_IDS[question.species[0]];
  return id == null ? null : speciesPath(id);
}
