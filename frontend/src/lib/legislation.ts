/** Réglementation d'une espèce telle que l'API la publie (`GET /species/:id/legislation`). */
export type Regime = 'domestic' | 'free' | 'free_up_to' | 'declaration' | 'authorisation' | 'prohibited' | 'trade_rules';

export interface RegimeRule {
  regime?: Regime | null;
  freeUpTo?: number | null;
  declarationUpTo?: number | null;
  /** Régime au-delà du dernier seuil. */
  above?: Regime | null;
}

export interface LegalCitation {
  article: string;
  quote: string;
  lang: string;
  text: { title: string; url: string; version: string };
}

export type BreedRuleCode =
  | 'prohibited'
  | 'authorisation'
  | 'declaration'
  | 'conditions'
  | 'permit_unregistered_prohibited'
  | 'unregistered_prohibited'
  | 'type_assessed'
  | 'early_generations'
  | 'generation_unclear'
  | 'regional_permit'
  | 'import_banned';

export interface LegislationDetails extends RegimeRule {
  checkedOn?: string;
  authority?: { name: string; url: string };
  variants?: (RegimeRule & { code: string })[];
  conditions?: string[];
  citations?: LegalCitation[];
  /** Pourquoi aucun régime n'est donné (`regime: null`). */
  reasonCode?: string | null;
  /** Le texte laisse un doute que seul un juriste peut trancher. */
  ambiguous?: boolean;
  euAnnex?: string | null;
  citesAppendix?: string | null;
  annexNote?: string | null;
  /** Règle propre à la race, quand un texte la nomme. */
  breedRule?: { rule: BreedRuleCode; citations: LegalCitation[] } | null;
}

export interface LegislationItem {
  /** Pays (`FR`), Région (`BE-WAL`) ou Union (`EU`). */
  country: string;
  /** `null` tant que le statut n'a pas été relu par une personne qualifiée. */
  status?: string | null;
  details?: LegislationDetails | null;
  sources?: string[];
  needsReview?: boolean;
}

export const countryOf = (item: Pick<LegislationItem, 'country'>) => item.country.split('-')[0];

/** Ligne qui cite les textes : la seule qu'un écran peut résumer. */
export const isCited = (item: LegislationItem): item is LegislationItem & { details: LegislationDetails } =>
  Boolean(item.details && (item.details.citations?.length || item.details.breedRule?.citations.length));

export type Reminder = 'prohibited' | 'acquisition' | 'authorisation' | 'formality' | 'declaration';

/** Rappel appelé par une règle de race : une race que le texte ne nomme pas n'en appelle aucun. */
const BREED_REMINDER: Partial<Record<BreedRuleCode, Reminder>> = {
  prohibited: 'prohibited',
  authorisation: 'authorisation',
  permit_unregistered_prohibited: 'authorisation',
  declaration: 'declaration',
};

/** Régime non établi, mais dont les textes disent déjà qu'une démarche ou une interdiction existe. */
const REASON_REMINDER: Record<string, Reminder> = { acquisition_banned: 'acquisition', first_animal_formality: 'formality' };

/**
 * Règle la plus contraignante qui justifie un rappel avant d'ajouter l'animal. Une forme domestique
 * hors des règles de la faune sauvage n'en appelle aucun : c'est presque toujours elle qu'on ajoute.
 */
export function reminderOf(items: LegislationItem[]): { item: LegislationItem & { details: LegislationDetails }; reminder: Reminder } | null {
  for (const reminder of ['prohibited', 'acquisition', 'authorisation', 'formality', 'declaration'] as const) {
    const item = items.filter(isCited).find(({ details }) => {
      if (details.breedRule && BREED_REMINDER[details.breedRule.rule] === reminder) return true;
      const domesticForm = details.variants?.some((v) => v.code === 'domestic_form' && v.regime === 'domestic');
      return (details.regime ?? REASON_REMINDER[details.reasonCode ?? '']) === reminder && !domesticForm;
    });
    if (item) return { item, reminder };
  }
  return null;
}
