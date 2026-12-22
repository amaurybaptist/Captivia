import { formatDay, isValidContact, phoneHref, speciesLabel } from '../format';

const t = (key: string) => key;
const cat = { commonName: 'Chat domestique', scientificName: 'Felis catus', category: 'mammifère', names: { de: 'Hauskatze' } };

describe('animal-share/format', () => {
  it('nom d’espèce : français en français, nom sourcé ailleurs, sinon le groupe traduit', () => {
    expect(speciesLabel(cat, 'fr', t)).toBe('Chat domestique');
    expect(speciesLabel(cat, 'de', t)).toBe('Hauskatze');
    // Jamais le nom français dans une autre langue.
    expect(speciesLabel(cat, 'en', t)).toBe('home.taxonomy.Mammalia');
    expect(speciesLabel({ ...cat, category: 'inconnu' }, 'en', t)).toBeNull();
    expect(speciesLabel(null, 'fr', t)).toBeNull();
  });

  it('jour calendaire sans décalage de fuseau', () => {
    expect(formatDay('2026-12-01', 'fr')).toBe('1 décembre 2026');
    expect(formatDay('2026-12-01T00:00:00.000Z', 'fr')).toBe('1 décembre 2026');
    expect(formatDay('?', 'fr')).toBe('?');
  });

  it('lien d’appel composable, y compris avec un « (0) » après l’indicatif', () => {
    expect(phoneHref('tel', '06 12 34 56 78')).toBe('tel:0612345678');
    expect(phoneHref('sms', '+33 (0)6 12 34 56 78')).toBe('sms:+33612345678');
    expect(phoneHref('tel', '(0)2 123 45 67')).toBe('tel:021234567');
  });

  it.each([
    ['phone', '06 12 34 56 78', true],
    ['phone', '12345', false],
    ['phone', 'appelez-moi', false],
    ['phone', '0612345678;ext=1', false],
    ['email', 'moka@example.test', true],
    ['email', 'moka@', false],
    ['email', '06 12 34 56 78', false],
  ] as const)('contact %s %p : %p', (kind, value, valid) => {
    expect(isValidContact({ kind, value })).toBe(valid);
  });
});
