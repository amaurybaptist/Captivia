/**
 * Ce que comprend chaque formule, règles de l'API à l'appui (limite d'animaux, page publique,
 * reproduction, projets d'habitat, fonctions réservées à un compte). Source unique du tableau de
 * l'accueil et de celui de la page Abonnement ; libellés : `plans.features`.
 */
export type OfferCell = boolean | 'one' | 'unlimited';

export interface OfferFeature {
  key: string;
  /** Sans compte (essai sur cet appareil). */
  guest: OfferCell;
  /** Compte gratuit. */
  free: OfferCell;
  premium: OfferCell;
  /** Détail utile une fois dans l'app : absent du tableau de l'accueil. */
  detail?: true;
}

export const OFFER_FEATURES: readonly OfferFeature[] = [
  { key: 'animals', guest: 'one', free: 'one', premium: 'unlimited' },
  { key: 'record', guest: true, free: true, premium: true },
  { key: 'reminders', guest: true, free: true, premium: true },
  { key: 'tracking', guest: true, free: true, premium: true },
  { key: 'species', guest: true, free: true, premium: true },
  { key: 'habitat', guest: true, free: true, premium: true },
  { key: 'print', guest: true, free: true, premium: true, detail: true },
  { key: 'export', guest: true, free: true, premium: true, detail: true },
  { key: 'sync', guest: false, free: true, premium: true },
  { key: 'safety', guest: false, free: true, premium: true },
  { key: 'publicPage', guest: false, free: false, premium: true },
  { key: 'habitatProjects', guest: false, free: false, premium: true },
  { key: 'breeding', guest: false, free: false, premium: true },
];
