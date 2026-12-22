import { defaultWeightUnit, formatWeight, fromKilograms, readWeightUnit, saveWeightUnit, toKilograms, weightUnitOf } from '../weight';

const plain = (value: string) => value.replace(/\s/g, ' ');

describe('poids dans l’unité de l’animal', () => {
  beforeEach(() => window.localStorage.clear());

  it('la dernière pesée donne l’unité, sinon la classe', () => {
    expect(defaultWeightUnit(0.045, 'mammal')).toBe('g');
    expect(defaultWeightUnit(4.2, 'reptile')).toBe('kg');
    expect(defaultWeightUnit(null, 'mammal')).toBe('kg');
    expect(defaultWeightUnit(undefined, 'reptile')).toBe('g');
    expect(defaultWeightUnit(null)).toBe('g');
  });

  it('l’unité choisie l’emporte et ne vaut que pour cet animal', () => {
    saveWeightUnit('a1', 'g');
    expect(readWeightUnit('a1')).toBe('g');
    expect(weightUnitOf('a1', 12)).toBe('g');
    expect(weightUnitOf('a2', 12)).toBe('kg');
  });

  it('conversion sans perte vers les kilogrammes de l’API', () => {
    expect(toKilograms(65, 'g')).toBe(0.065);
    expect(toKilograms(4.2, 'kg')).toBe(4.2);
    expect(fromKilograms(0.065, 'g')).toBe(65);
    expect(fromKilograms(2.345, 'kg')).toBe(2.345);
    expect(fromKilograms(toKilograms(12.5, 'g'), 'g')).toBe(12.5);
  });

  it('mise en forme dans la locale, dans l’unité demandée', () => {
    expect(plain(formatWeight(0.54, 'fr'))).toBe('540 g');
    expect(plain(formatWeight(2.34, 'fr'))).toBe('2,34 kg');
    expect(plain(formatWeight(2.34, 'fr', false, 'g'))).toBe('2 340 g');
    expect(plain(formatWeight(12.456, 'fr'))).toBe('12,46 kg');
    expect(formatWeight(0.06, 'en', true)).toBe('+60 g');
    // Une mygale ou une mante : le dixième de gramme compte.
    expect(plain(formatWeight(0.0045, 'fr'))).toBe('4,5 g');
    expect(plain(formatWeight(0.0615, 'fr'))).toBe('61,5 g');
    expect(plain(formatWeight(0.4567, 'fr'))).toBe('457 g');
  });
});
