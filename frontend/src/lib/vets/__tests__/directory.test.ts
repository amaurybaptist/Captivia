import { distanceKm, findVets, localityMatches, localitySuggestions, mapSearchLink, officeMapLink, safeEmail, safePhone, safeWebsite, VET_OFFICES } from '../directory';
import { vetDirectoryPath, vetSearchQuery } from '../search-query';

describe('annuaire vétérinaire local', () => {
  it('retrouve les cabinets répertoriés à Andenne et dans la région avec contacts, sans données inventées', () => {
    const results = findVets(localityMatches('Andenne'), 10);
    expect(results.map((office) => office.name)).toEqual(expect.arrayContaining(['Vet & Compagnie', 'Centre vétérinaire du Poilsart', 'Les amis des ours', 'Vet33 Maizeret/Andenne', 'VTnac Hingeon']));
    expect(results.find((office) => office.name === 'Vet & Compagnie')).toMatchObject({ phone: '0475 49 23 29', website: 'https://vet-compagnie.com/', approximate: true });
    expect(results.find((office) => office.name === 'VTnac Hingeon')).toMatchObject({ nac: true });
    expect(results.filter((office) => office.id === 'n12065960431')).toHaveLength(1);
    expect(results.every((office) => office.distance <= 10)).toBe(true);
    expect(VET_OFFICES.length).toBeGreaterThan(800);
  });
  it('cherche une ville, un code postal ou une ville et son code', () => {
    expect(localityMatches('5300').some((place) => place.name === 'Andenne')).toBe(true);
    expect(localityMatches('vétérinaire Andenne 5300')).toEqual(localityMatches('Andenne'));
    expect(localityMatches('  LIÈGE ').some((place) => place.name === 'Liège')).toBe(true);
    expect(findVets(localityMatches('5300'), 5).length).toBeGreaterThan(3);
    expect(localityMatches('Atlantide')).toEqual([]);
    expect(localitySuggestions('Andenn').some((place) => place.name === 'Andenne')).toBe(true);
    expect(findVets([], 10)).toEqual([]);
  });
  it('calcule les distances à vol d’oiseau', () => {
    expect(distanceKm([50, 5], [50, 5])).toBe(0);
    expect(distanceKm([50, 5], [51, 5])).toBeCloseTo(111.195, 2);
    expect(findVets(localityMatches('Andenne'), 5).every((office) => office.distance <= 5)).toBe(true);
  });
  it('ne permet que des liens de contact valides et des cartes réelles', () => {
    expect(safeWebsite('javascript:alert(1)')).toBeNull();
    expect(safeWebsite('https://user:pass@vet.test')).toBeNull();
    expect(safeWebsite('https://vet.test/contact')).toBe('https://vet.test/contact');
    expect(safePhone('+32 (0)81 39 53 80')).toBe('tel:+3281395380');
    expect(safePhone('0032 81 39 53 80')).toBe('tel:+3281395380');
    expect(safePhone('javascript:foobar')).toBeNull();
    expect(safeEmail('x@y.test?body=evil')).toBeNull();
    expect(safeEmail('vet@example.org')).toBe('mailto:vet@example.org');
    expect(officeMapLink({ id: 'n123', point: [50, 5] })).toBe('https://www.openstreetmap.org/node/123');
    expect(officeMapLink(VET_OFFICES.find((office) => office.name === 'Vet & Compagnie')!)).toContain('Rue%20Camus');
    expect(mapSearchLink('Andenne & Huy', 'vétérinaire')).toContain('Andenne%20%26%20Huy');
  });
  it.each(['vétérinaire Andenne', 'veterinarios Andenne', 'vet Andenne', 'Tierärzte Andenne', 'veterinari Andenne', 'dierenartsen Andenne'])('raccourci global %s', (value) => {
    expect(vetDirectoryPath(vetSearchQuery(value)!)).toBe('/veterinaires?q=Andenne');
    expect(vetSearchQuery('boa constrictor')).toBeNull();
    expect(vetSearchQuery('Vétérinaires')).toBe('');
  });
});
