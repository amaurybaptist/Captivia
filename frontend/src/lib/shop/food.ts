/**
 * Nourriture proposée à l'achat sous la section Alimentation. Elle suit ce que dit la fiche : un foin
 * pour un lapin, des insectes pour un insectivore. Dans le doute (tortue terrestre nourrie de plantes
 * sauvages, régime mal connu), rien : un lien vaudrait conseil.
 */
import { habitatSpeciesId } from '@/lib/habitat/studio/match';
import { shopsOf, type Aisle, type Shop, type ShopCountry } from './shops';
import type { ShopTerm } from './terms';

/**
 * Magasins de terrariophilie dont la recherche renvoie bien l'aliment (noms des produits relevés le
 * 23 décembre 2026). Un pays absent n'a pas de lien : sa recherche donnait des animaux à la place des proies.
 */
const PREY_SHOPS = {
  feeder_insects: { FR: 'fermetropicale', BE: 'fermetropicale', DE: 'terraristikladen', ES: 'reptilmadrid', IT: 'herpitalia', PT: 'vivum', GB: 'swellreptiles' },
  fruit_flies: { FR: 'fermetropicale', BE: 'fermetropicale', DE: 'terraristikladen', ES: 'reptilmadrid', IT: 'herpitalia', PT: 'vivum', GB: 'swellreptiles' },
  frozen_rodents: { FR: 'fermetropicale', BE: 'fermetropicale', IT: 'herpitalia', PT: 'vivum', GB: 'swellreptiles' },
} satisfies Partial<Record<ShopTerm, Partial<Record<ShopCountry, string>>>>;

export type Prey = keyof typeof PREY_SHOPS;

export function preyShop(country: ShopCountry, prey: Prey): Shop | undefined {
  const shops: Partial<Record<ShopCountry, string>> = PREY_SHOPS[prey];
  return shopsOf(country).find((shop) => shop.id === shops[country]);
}

export interface Food {
  /** Clé de `store.buy.food`. */
  label: string;
  term: ShopTerm;
  aisle: Aisle;
  /** Insectes vivants et proies congelées : seuls des magasins spécialisés en vendent. */
  prey?: Prey;
}

export interface FoodContext {
  scientificName: string | null | undefined;
  category?: string | null;
  dietType?: string | null;
}

const INSECTS: Food = { label: 'insects', term: 'feeder_insects', aisle: 'terrarium', prey: 'feeder_insects' };
const FLIES: Food = { label: 'insects', term: 'fruit_flies', aisle: 'terrarium', prey: 'fruit_flies' };
const RODENTS: Food = { label: 'frozenRodents', term: 'frozen_rodents', aisle: 'terrarium', prey: 'frozen_rodents' };
const FISH: Food = { label: 'fishFood', term: 'fish_food', aisle: 'aquarium' };

/** Espèce ou genre, races et sous-espèces comprises. */
const BY_TAXON: readonly [taxa: readonly string[], food: Food][] = [
  [['canis familiaris', 'canis lupus familiaris'], { label: 'dogFood', term: 'dog_food', aisle: 'mammals' }],
  [['felis catus'], { label: 'catFood', term: 'cat_food', aisle: 'mammals' }],
  [['oryctolagus cuniculus'], { label: 'hay', term: 'hay:rabbit', aisle: 'mammals' }],
  [['cavia porcellus'], { label: 'hay', term: 'hay:guineapig', aisle: 'mammals' }],
  [['chinchilla'], { label: 'hay', term: 'hay:chinchilla', aisle: 'mammals' }],
  [['octodon degus'], { label: 'hay', term: 'hay:degu', aisle: 'mammals' }],
  [['mesocricetus auratus', 'phodopus', 'cricetulus griseus'], { label: 'rodentFood', term: 'food:hamster', aisle: 'mammals' }],
  [['rattus norvegicus'], { label: 'rodentFood', term: 'food:rat', aisle: 'mammals' }],
  [['meriones unguiculatus'], { label: 'rodentFood', term: 'food:gerbil', aisle: 'mammals' }],
  [['mustela putorius furo', 'mustela furo'], { label: 'ferretFood', term: 'food:ferret', aisle: 'mammals' }],
  [['gallus gallus domesticus', 'gallus domesticus'], { label: 'henFeed', term: 'hen_feed', aisle: 'birds' }],
  [['melopsittacus', 'nymphicus', 'agapornis', 'forpus', 'neophema'], { label: 'birdSeed', term: 'parakeet_food', aisle: 'birds' }],
  [['serinus canaria', 'taeniopygia', 'lonchura', 'erythrura', 'chloebia'], { label: 'birdSeed', term: 'canary_food', aisle: 'birds' }],
  [['dendrobates', 'ranitomeya', 'phyllobates', 'epipedobates', 'oophaga', 'adelphobates', 'mantella'], FLIES],
  [['python', 'pantherophis', 'heterodon', 'lampropeltis', 'boa', 'epicrates', 'morelia', 'antaresia', 'corallus', 'pituophis', 'lichanura'], RODENTS],
];

/** Espèces de l'atelier dont l'aliment ne se déduit pas du régime. */
const BY_STUDIO: Record<string, Food> = {
  betta: { ...FISH, term: 'betta_food' },
  goldfish: { ...FISH, term: 'goldfish_food' },
  clownfish: { ...FISH, term: 'marine_fish_food' },
  neon: FISH, guppy: FISH, corydoras: FISH, zebrafish: FISH, angelfish: FISH, platy: FISH, dwarfgourami: FISH,
  shrimp: { label: 'shrimpFood', term: 'shrimp_food', aisle: 'aquarium' },
  axolotl: { label: 'axolotlFood', term: 'axolotl_food', aisle: 'aquarium' },
  muskturtle: { label: 'turtleFood', term: 'turtle_food', aisle: 'aquarium' },
  crested: { label: 'geckoFood', term: 'crested_gecko_food', aisle: 'terrarium' },
  leopard: INSECTS, bearded: INSECTS, daygecko: INSECTS, chameleon: INSECTS, treefrog: INSECTS, tarantula: INSECTS, mantis: INSECTS,
};

const PREY_EATERS = new Set(['reptile', 'amphibien', 'arachnide', 'insecte']);

export function foodOf({ scientificName, category, dietType }: FoodContext): Food | null {
  const name = (scientificName ?? '').trim().toLowerCase();
  if (!name) return null;
  const listed = BY_TAXON.find(([taxa]) => taxa.some((taxon) => name === taxon || name.startsWith(`${taxon} `)));
  if (listed) return listed[1];
  const studio = BY_STUDIO[habitatSpeciesId(scientificName) ?? ''];
  if (studio) return studio;
  return dietType === 'insectivore' && PREY_EATERS.has(category?.toLowerCase() ?? '') ? INSECTS : null;
}
