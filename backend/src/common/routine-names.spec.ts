import { getRoutineTemplatesForCategory } from '../../prisma/species-routine-templates';
import { knownRoutineName, translateRoutineName } from './routine-names';

const LOCALES = ['fr', 'en', 'de', 'es', 'it', 'pt'];
const CATEGORIES = [
  'reptile',
  'mammifère',
  'oiseau',
  'poisson',
  'amphibien',
  'insecte',
  'arachnide',
  'inconnue',
];
const names = [
  ...new Set(
    CATEGORIES.flatMap((c) =>
      getRoutineTemplatesForCategory(c).map((t) => t.name),
    ),
  ),
];

describe('noms des routines recommandées', () => {
  // Un modèle ajouté sans traduction s'afficherait en français dans les cinq autres langues.
  it.each(names)('« %s » est traduit dans les six langues', (name) => {
    expect(knownRoutineName(name, 'fr')).toBe(name);
    const translated = LOCALES.map((l) => knownRoutineName(name, l));
    expect(translated.every(Boolean)).toBe(true);
    expect(knownRoutineName(name, 'en')).not.toBe(name);
    expect(knownRoutineName(name, 'de')).not.toBe(name);
  });

  it('une routine enregistrée dans une langue suit la langue du compte', () => {
    expect(translateRoutineName('Wasserwechsel', 'fr')).toBe(
      "Changement d'eau",
    );
    expect(translateRoutineName('Water change', 'pt-PT')).toBe(
      'Mudança da água',
    );
  });

  it('un nom personnel, vide ou absent reste tel quel', () => {
    expect(translateRoutineName('Brosser Félix', 'en')).toBe('Brosser Félix');
    expect(translateRoutineName('constructor', 'en')).toBe('constructor');
    expect(translateRoutineName(null, 'en')).toBeNull();
  });
});
