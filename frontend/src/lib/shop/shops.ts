/**
 * Magasins en ligne proposés sur la page Magasin et à côté des listes de matériel.
 *
 * Les adresses sont celles des magasins ; l'affiliation s'y ajoute dans `affiliate.ts` quand un compte
 * est accepté. Un magasin n'entre ici qu'après contrôle de son adresse, de ses rayons et, s'il en a
 * une, de l'adresse de sa recherche (dernier contrôle : 23 décembre 2026).
 */
export const AISLES = ['mammals', 'birds', 'aquarium', 'terrarium'] as const;
export type Aisle = (typeof AISLES)[number];
export const isAisle = (value: string | null | undefined): value is Aisle => AISLES.includes(value as Aisle);

export const SHOP_COUNTRIES = ['FR', 'BE', 'CH', 'DE', 'ES', 'IT', 'PT', 'GB'] as const;
export type ShopCountry = (typeof SHOP_COUNTRIES)[number];

export interface Shop {
  id: string;
  name: string;
  url: string;
  /** Adresse de la recherche, à laquelle s'ajoute l'article. Absente quand le site n'en a pas de stable. */
  search?: string;
  aisles: readonly Aisle[];
}

const ALL = AISLES;
const COMPANIONS = ['mammals', 'birds', 'aquarium'] as const;

const amazon = (host: string): Shop => ({ id: 'amazon', name: 'Amazon', url: `https://${host}/`, search: `https://${host}/s?k=`, aisles: ALL });
const zooplus = (host: string, aisles: readonly Aisle[] = COMPANIONS): Shop => ({
  id: 'zooplus',
  name: 'zooplus',
  url: `https://www.zooplus.${host}/`,
  search: `https://www.zooplus.${host}/search/results?q=`,
  aisles,
});

/** Le premier de chaque pays a une recherche et couvre tous les rayons : les listes de matériel comptent dessus. */
const SHOPS: Record<ShopCountry, readonly Shop[]> = {
  FR: [
    amazon('www.amazon.fr'),
    zooplus('fr', ALL),
    { id: 'maxizoo', name: 'Maxi Zoo', url: 'https://www.maxizoo.fr/', search: 'https://www.maxizoo.fr/search/?text=', aisles: ALL },
    { id: 'animalis', name: 'Animalis', url: 'https://www.animalis.com/', search: 'https://www.animalis.com/recherche?q=', aisles: ALL },
    { id: 'wanimo', name: 'Wanimo', url: 'https://www.wanimo.com/', search: 'https://www.wanimo.com/search?q=', aisles: ['mammals'] },
    { id: 'fermetropicale', name: 'La Ferme Tropicale', url: 'https://www.lafermetropicale.com/', search: 'https://www.lafermetropicale.com/recherche?controller=search&s=', aisles: ['terrarium'] },
    { id: 'reptilesplanet', name: 'Reptiles Planet', url: 'https://store.reptiles-planet.com/', search: 'https://store.reptiles-planet.com/search?q=', aisles: ['terrarium'] },
    { id: 'aquastore', name: 'Aqua Store', url: 'https://www.aqua-store.fr/', aisles: ['aquarium'] },
  ],
  BE: [
    amazon('www.amazon.com.be'),
    zooplus('be'),
    { id: 'maxizoo', name: 'Maxi Zoo', url: 'https://www.maxizoo.be/fr/', search: 'https://www.maxizoo.be/fr/search/?text=', aisles: ALL },
    { id: 'ornibird', name: 'Ornibird', url: 'https://www.ornibird.com/fr/', search: 'https://www.ornibird.com/fr/recherche?controller=search&s=', aisles: ['birds'] },
    // Livre la Belgique (page « Livraison » du magasin).
    { id: 'fermetropicale', name: 'La Ferme Tropicale', url: 'https://www.lafermetropicale.com/', search: 'https://www.lafermetropicale.com/recherche?controller=search&s=', aisles: ['terrarium'] },
  ],
  CH: [
    // Amazon n'a pas de site suisse.
    amazon('www.amazon.de'),
    zooplus('ch'),
    { id: 'fressnapf', name: 'Fressnapf', url: 'https://www.fressnapf.ch/', search: 'https://www.fressnapf.ch/de/search/?text=', aisles: ALL },
  ],
  DE: [
    amazon('www.amazon.de'),
    zooplus('de'),
    { id: 'fressnapf', name: 'Fressnapf', url: 'https://www.fressnapf.de/', search: 'https://www.fressnapf.de/search/?text=', aisles: ALL },
    { id: 'reptilienkosmos', name: 'Reptilienkosmos', url: 'https://www.reptilienkosmos.de/', search: 'https://www.reptilienkosmos.de/suche?search=', aisles: ['terrarium'] },
    { id: 'terraristikladen', name: 'Terraristikladen', url: 'https://www.terraristikladen.de/', search: 'https://www.terraristikladen.de/search?search=', aisles: ['terrarium'] },
    { id: 'garnelio', name: 'Garnelio', url: 'https://www.garnelio.de/', search: 'https://www.garnelio.de/search?q=', aisles: ['aquarium'] },
  ],
  ES: [
    amazon('www.amazon.es'),
    zooplus('es'),
    { id: 'kiwoko', name: 'Kiwoko', url: 'https://www.kiwoko.com/', search: 'https://www.kiwoko.com/busqueda?q=', aisles: ALL },
    { id: 'tiendanimal', name: 'Tiendanimal', url: 'https://www.tiendanimal.es/', aisles: ALL },
    { id: 'reptilmadrid', name: 'Reptil Madrid', url: 'https://www.reptilmadrid.com/', search: 'https://www.reptilmadrid.com/?post_type=product&s=', aisles: ['terrarium'] },
  ],
  IT: [
    amazon('www.amazon.it'),
    zooplus('it'),
    { id: 'arcaplanet', name: 'Arcaplanet', url: 'https://www.arcaplanet.it/', search: 'https://www.arcaplanet.it/s?q=', aisles: ['mammals'] },
    { id: 'herpitalia', name: 'Herp Italia', url: 'https://herp-italia.com/it/', search: 'https://herp-italia.com/it/ricerca?controller=search&s=', aisles: ['terrarium'] },
  ],
  PT: [
    // Amazon n'a pas de site portugais.
    amazon('www.amazon.es'),
    zooplus('pt'),
    { id: 'tiendanimal', name: 'Tiendanimal', url: 'https://www.tiendanimal.pt/', search: 'https://www.tiendanimal.pt/pesquisa?q=', aisles: ALL },
    { id: 'kiwoko', name: 'Kiwoko', url: 'https://www.kiwoko.pt/', aisles: ALL },
    { id: 'vivum', name: 'Vivum', url: 'https://vivum.pt/pt/', search: 'https://vivum.pt/pt/pesquisa?s=', aisles: ['terrarium'] },
  ],
  GB: [
    amazon('www.amazon.co.uk'),
    zooplus('co.uk', ['mammals', 'birds']),
    { id: 'petsathome', name: 'Pets at Home', url: 'https://www.petsathome.com/', search: 'https://www.petsathome.com/search?searchTerm=', aisles: ALL },
    { id: 'swellreptiles', name: 'Swell Reptiles', url: 'https://www.reptiles.swelluk.com/', search: 'https://www.reptiles.swelluk.com/catalogsearch/result/?q=', aisles: ['terrarium'] },
    { id: 'northampton', name: 'Northampton Reptile Centre', url: 'https://www.reptilecentre.com/', search: 'https://www.reptilecentre.com/search?q=', aisles: ['terrarium'] },
    { id: 'swell', name: 'Swell UK', url: 'https://www.swelluk.com/', search: 'https://www.swelluk.com/catalogsearch/result/?q=', aisles: ['aquarium'] },
  ],
};

/** Le pays de la personne, ou le plus proche dont on a les magasins (Luxembourg : France ou Allemagne). */
export function shopCountry(home: string, locale: string): ShopCountry {
  if ((SHOP_COUNTRIES as readonly string[]).includes(home)) return home as ShopCountry;
  return locale === 'de' ? 'DE' : 'FR';
}

export const shopsOf = (country: ShopCountry, aisle?: Aisle | null): Shop[] =>
  SHOPS[country].filter((shop) => !aisle || shop.aisles.includes(aisle));

/** La recherche de l'article si le magasin en a une, son accueil sinon. */
export function shopHref(shop: Shop, query?: string | null): string {
  const text = query?.trim();
  return text && shop.search ? `${shop.search}${encodeURIComponent(text)}` : shop.url;
}
