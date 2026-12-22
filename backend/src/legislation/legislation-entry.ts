/**
 * Ce qu'un texte officiel prévoit pour un particulier qui détient l'animal. Écrit dans
 * `SpeciesLegislation.details` par `prisma/import-legislation.ts`, depuis `prisma/legislation/<PAYS>.json`.
 * Une lecture du texte n'est pas un avis juridique : `needsReview` reste vrai tant qu'une personne
 * qualifiée ne l'a pas levé.
 */
export const REGIMES = [
  'domestic',
  'free',
  'free_up_to',
  'declaration',
  'authorisation',
  'prohibited',
  /** Seul le commerce est réglé (annexes B à D du règlement CITES) : rien n'est dit de la détention. */
  'trade_rules',
] as const;
export type Regime = (typeof REGIMES)[number];

/** Règle propre à une race. */
export const BREED_RULES = [
  'prohibited',
  'authorisation',
  'declaration',
  'conditions',
  /** Permis avec pedigree, acquisition interdite sans. */
  'permit_unregistered_prohibited',
  /** Seul le chien sans pedigree est visé. */
  'unregistered_prohibited',
  /** Race non nommée ; la morphologie du chien décide. */
  'type_assessed',
  /** Premières générations issues d'une espèce sauvage. */
  'early_generations',
  'generation_unclear',
  /** Permis demandé par certaines régions seulement. */
  'regional_permit',
  /** Entrée dans le pays interdite ; la détention relève des régions. */
  'import_banned',
] as const;
export type BreedRuleCode = (typeof BREED_RULES)[number];

/** Régime et seuils ; `above` : régime au-delà du dernier seuil. */
export interface RegimeRule {
  regime: Regime | null;
  freeUpTo?: number | null;
  declarationUpTo?: number | null;
  above?: Regime | null;
}

export interface LegalCitation {
  article: string;
  quote: string;
  lang: string;
  text: { title: string; url: string; version: string };
}

export interface LegislationDetails extends RegimeRule {
  needsReview: boolean;
  /** Date à laquelle les textes ont été ouverts. */
  checkedOn: string;
  authority: { name: string; url: string };
  /** Cas où la règle change : forme domestique, sexe, taille, génération d'hybride… */
  variants: (RegimeRule & { code: string })[];
  conditions: string[];
  citations: LegalCitation[];
  /** Pourquoi aucun régime n'est donné. */
  reasonCode?: string | null;
  /** Le texte laisse un doute que seul un juriste peut trancher. */
  ambiguous: boolean;
  euAnnex?: string | null;
  citesAppendix?: string | null;
  annexNote?: string | null;
  /** Race nommée par le texte : s'ajoute à la règle de l'espèce. */
  breedRule?: {
    rule: BreedRuleCode;
    citations: LegalCitation[];
  } | null;
}

/** Le détail vient-il d'un texte officiel ouvert et cité ? (Les anciennes lignes n'en ont pas.) */
export function isSourcedEntry(
  details: unknown,
): details is LegislationDetails {
  const d = details as Partial<LegislationDetails> | null;
  const cited = (list?: LegalCitation[]) =>
    Array.isArray(list) &&
    list.some((c) => c.quote && c.text?.url?.startsWith('https://'));
  return Boolean(d) && (cited(d?.citations) || cited(d?.breedRule?.citations));
}
