/**
 * Fonctions que le site a le droit d'annoncer : un interrupteur chacune. Fermé, rien n'en parle (accueil,
 * pied de page, tableau de l'offre) ; ouvert, tout suit. `shipped-features.test.ts` refuse un
 * interrupteur ouvert sans la page correspondante, et signale une page livrée mais encore tue.
 */
export interface ShippedFeature {
  shipped: boolean;
  /** Page de la fonction, ouverte à tous. Absente : la fonction vit dans la fiche d'un animal. */
  href?: string;
  /** Sans adresse publique : page qui prouve la livraison, sous `app/[locale]`. */
  page?: string;
  /** Page derrière une session : hors du plan du site. */
  private?: true;
}

export const FEATURES = {
  /** Annuaire des aliments, plantes et produits dangereux. */
  dangers: { shipped: false, href: '/dangers' },
  /** Lien des soins du jour, pour la personne qui garde l'animal. */
  sitter: { shipped: false },
  /** Avis de recherche « animal perdu ». */
  lost: { shipped: false },
  quiz: { shipped: true, href: '/jeu' },
  /** Jeu « Qu'est-ce qui cloche ? ». */
  habitatGame: { shipped: false, href: '/jeu/habitat' },
  /** Tri « Dangereux ou pas ? » (adresse à confirmer à la livraison). */
  dangerSort: { shipped: false, href: '/jeu/dangers' },
  /** « Qui suis-je ? » (adresse à confirmer à la livraison). */
  whoAmI: { shipped: false, href: '/jeu/qui-suis-je' },
  /** Relevés d'aquarium et de terrarium. */
  readings: { shipped: false, page: '/mes-animaux/[id]/releves' },
  expenses: { shipped: false, href: '/depenses', private: true },
} satisfies Record<string, ShippedFeature>;

/** Pages livrées à déclarer dans le plan du site. */
export const shippedPublicPaths = (): string[] =>
  (Object.values(FEATURES) as ShippedFeature[]).flatMap(({ shipped, href, private: hidden }) => (shipped && href && !hidden ? [href] : []));

export type FeatureKey = keyof typeof FEATURES;

export const isShipped = (key: FeatureKey): boolean => FEATURES[key].shipped;
