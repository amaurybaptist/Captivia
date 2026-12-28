import { localityMatches, localitySuggestions } from '../../directory/geography';
import { safeEmail, safePhone, safeWebsite } from '../../directory/contact';
import { findPetShops, PET_SHOPS, petShopMapLink } from '../directory';

describe('annuaire des animaleries', () => {
  it('trouve de vraies animaleries à Dinant/5500 et dans les environs', () => {
    const results = findPetShops(localityMatches('5500'), 20);
    const dinant = results.find((shop) => shop.name === 'Poils & Plumes Dinant')!;
    expect(dinant).toMatchObject({
      website: 'https://www.poilsetplumes.be/dinant',
      phone: '082 64 45 00',
      email: 'dinant@poilsetplumes.be',
      hours: 'Mo-Sa 09:00-18:00; Su off',
      checked: '2026-12-28',
    });
    expect(safeWebsite(dinant.website)).toBe('https://www.poilsetplumes.be/dinant');
    expect(safePhone(dinant.phone)).toBe('tel:082644500');
    expect(safeEmail(dinant.email)).toBe('mailto:dinant@poilsetplumes.be');
    expect(petShopMapLink(dinant)).toMatch(/^https:\/\//);
    expect(results.map((shop) => shop.name)).toEqual(expect.arrayContaining(['Animis – Mr.Bricolage Dinant', 'Poils & Plumes Ciney']));
    expect(results.every((shop, index) => shop.distance <= 20 && (!index || results[index - 1].distance <= shop.distance))).toBe(true);
    expect(new Set(results.map((shop) => shop.id)).size).toBe(results.length);
  });
  it('cherche une ville, un code postal, des suggestions et une zone inconnue', () => {
    expect(localityMatches('Dinant 5500').some((place) => place.name === 'Dinant')).toBe(true);
    expect(localitySuggestions('Dinan').some((place) => place.name === 'Dinant')).toBe(true);
    expect(findPetShops(localityMatches('Atlantide'), 20)).toEqual([]);
    expect(findPetShops(localityMatches('Dinant'), 5).every((shop) => shop.distance <= 5)).toBe(true);
  });
  it('dispose de données ouvertes nationales et de liens sûrs', () => {
    expect(PET_SHOPS.length).toBeGreaterThan(300);
    expect(findPetShops(localityMatches('9000'), 20).length).toBeGreaterThan(0);
    expect(findPetShops(localityMatches('1000'), 20).length).toBeGreaterThan(0);
    expect(safeWebsite('javascript:alert(1)')).toBeNull();
    expect(safeEmail('x@y.test?body=evil')).toBeNull();
  });
});
