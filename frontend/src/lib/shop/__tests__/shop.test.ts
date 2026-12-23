import { affiliateHref, affiliatedShopNames, buyShop, isAffiliated, parseAffiliateLinks } from '../affiliate';
import { AISLES, SHOP_COUNTRIES, shopCountry, shopHref, shopsOf } from '../shops';
import { NOT_FOR_SALE, SHOP_TERMS, aisleOfCategory, equipmentTerm, searchWords, shopLanguage, studioTerm } from '../terms';
import { buildChecklist } from '@/lib/habitat/studio/checklist';
import { computeSizing, startingDimensions } from '@/lib/habitat/studio/sizing';
import { HABITAT_RULES, HABITAT_SPECIES } from '@/lib/habitat/studio/species';

const AWIN = 'https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&ued={url}';

describe('magasins', () => {
  it.each(SHOP_COUNTRIES)('%s : adresses https sans suivi, chaque rayon est couvert', (country) => {
    const shops = shopsOf(country);
    expect(new Set(shops.map((shop) => shop.id)).size).toBe(shops.length);
    for (const shop of shops) {
      for (const address of [shop.url, shop.search].filter(Boolean) as string[]) {
        expect(new URL(address).protocol).toBe('https:');
        expect(address).not.toMatch(/tag=|aff|utm_/);
      }
    }
    for (const aisle of AISLES) {
      expect(shopsOf(country, aisle).length).toBeGreaterThan(0);
      expect(buyShop(country, aisle).search).toBeTruthy();
    }
    expect(buyShop(country).id).toBe('amazon');
  });

  it('pays sans liste : le voisin de la même langue', () => {
    expect(shopCountry('LU', 'fr')).toBe('FR');
    expect(shopCountry('LU', 'de')).toBe('DE');
    expect(shopCountry('BE', 'de')).toBe('BE');
  });

  it('l’article est encodé ; sans article ou sans recherche, l’accueil du magasin', () => {
    const [amazon] = shopsOf('FR');
    expect(shopHref(amazon, ' filtre & pompe ')).toBe('https://www.amazon.fr/s?k=filtre%20%26%20pompe');
    expect(shopHref(amazon, '  ')).toBe('https://www.amazon.fr/');
    expect(shopHref({ ...amazon, search: undefined }, 'filtre')).toBe('https://www.amazon.fr/');
  });
});

describe('affiliation', () => {
  const programs = parseAffiliateLinks(`FR.amazon=captivia-21  BE.zooplus=${AWIN}`);
  const shop = (country: 'FR' | 'BE', id: string) => shopsOf(country).find((entry) => entry.id === id)!;

  it('sans réglage, rien n’est affilié et l’adresse ne change pas', () => {
    expect(affiliatedShopNames()).toEqual([]);
    const amazon = shop('FR', 'amazon');
    expect(isAffiliated('FR', amazon)).toBe(false);
    expect(affiliateHref('FR', amazon, 'https://www.amazon.fr/s?k=uvb')).toBe('https://www.amazon.fr/s?k=uvb');
  });

  it('Amazon reçoit l’identifiant de suivi, la régie l’adresse encodée', () => {
    expect(affiliateHref('FR', shop('FR', 'amazon'), 'https://www.amazon.fr/s?k=uvb', programs)).toBe('https://www.amazon.fr/s?k=uvb&tag=captivia-21');
    const tracked = new URL(affiliateHref('BE', shop('BE', 'zooplus'), 'https://www.zooplus.be/search/results?q=a%20b', programs));
    expect(tracked.host).toBe('www.awin1.com');
    expect(tracked.searchParams.get('ued')).toBe('https://www.zooplus.be/search/results?q=a%20b');
    expect(affiliatedShopNames(programs)).toEqual(['Amazon', 'zooplus']);
  });

  it('les listes de matériel préfèrent le magasin affilié du pays, s’il couvre le rayon', () => {
    expect(isAffiliated('BE', shop('BE', 'amazon'), programs)).toBe(false);
    expect(buyShop('BE', 'aquarium', programs).id).toBe('zooplus');
    expect(buyShop('BE', 'terrarium', programs).id).toBe('amazon');
    expect(buyShop('BE', null, programs).id).toBe('amazon');
  });

  it.each(['', 'n’importe quoi', 'FR.inconnu=x-21', 'XX.amazon=x-21', 'FR.amazon=', 'FR.amazon=a&b=c', 'FR.zooplus=https://regie.test/', 'FR.zooplus=http://regie.test/{url}', 'FR.zooplus=javascript:{url}'])(
    'réglage mal formé « %s » : ignoré, le lien reste ordinaire',
    (raw) => expect(parseAffiliateLinks(raw).size).toBe(0),
  );
});

describe('mots de recherche', () => {
  it('chaque article a ses mots dans les six langues', () => {
    for (const term of SHOP_TERMS) for (const country of SHOP_COUNTRIES) expect(searchWords(term, shopLanguage(country)).trim()).not.toBe('');
  });

  it('un même mot cherche le bon produit selon l’animal', () => {
    const list = (...categories: string[]) => categories.map((category) => ({ category }));
    expect(equipmentTerm('gamelle', list('couchage', 'gamelle', 'jouet'), 'mammals')).toBe('dog_bowls');
    expect(equipmentTerm('gamelle', list('couchage', 'gamelle', 'litiere'), 'mammals')).toBe('cat_bowls');
    expect(equipmentTerm('gamelle', list('terrarium', 'gamelle'), aisleOfCategory('reptile'))).toBe('terrarium_dish');
    expect(equipmentTerm('chauffage', list('aquaterrarium', 'chauffage'), aisleOfCategory('reptile'))).toBe('aquarium_heater');
    expect(equipmentTerm('cage', list('cage'), aisleOfCategory('oiseau'))).toBe('bird_cage');
    expect(equipmentTerm('thermostat', list('thermostat'), null)).toBe('thermostat');
  });

  it('dans le doute, pas de lien', () => {
    expect(equipmentTerm('cage', [{ category: 'cage' }], null)).toBeNull();
    expect(equipmentTerm('enclos', [{ category: 'enclos' }], 'mammals')).toBeNull();
    expect(equipmentTerm('inconnu', [], 'mammals')).toBeNull();
  });

  it('atelier : chaque ligne a sa recherche, sauf ce qui ne s’achète pas', () => {
    const without = new Set<string>();
    for (const species of HABITAT_SPECIES) {
      const list = buildChecklist(species, computeSizing(species, startingDimensions(species), HABITAT_RULES), HABITAT_RULES);
      for (const entry of list) if (!studioTerm(species, entry.code, entry.details)) without.add(entry.code === 'substrate' ? `substrate:${entry.details?.[0]}` : entry.code);
    }
    const allowed = new Set<string>([...NOT_FOR_SALE, 'substrate:bare']);
    expect([...without].filter((code) => !allowed.has(code))).toEqual([]);
  });
});
