import { buildSearchText, parseSearchQuery } from './species-search';
import { speciesGroup } from './species-groups';
import { euInvasiveNotice } from './eu-invasive-species';
import { currentSpeciesId, RETIRED_SPECIES } from './retired-species';

describe('Texte de recherche du catalogue', () => {
  const chien = {
    speciesId: 5287871,
    commonNameFr: 'Chien',
    scientificName: 'Canis familiaris',
    category: 'mammifère',
    names: ['Dog', 'Hund'],
  };

  it('sans accents, tirets ni apostrophes ; nom répété sans espace pour l’égalité', () => {
    const text = buildSearchText({
      speciesId: 5281775,
      commonNameFr: "Cochon d'Inde",
      scientificName: 'Cavia porcellus',
      category: 'mammifère',
    });
    expect(text).toContain(' cochon d inde ');
    expect(text).toContain('=cochondinde;');
    expect(text).toContain('=cobaye;');
  });

  it('une race porte les noms de son espèce, dans une partie distincte', () => {
    const [own, parent] = buildSearchText(
      {
        speciesId: 2000000001,
        commonNameFr: 'Beagle',
        scientificName: 'Canis lupus familiaris',
        category: 'mammifère',
      },
      chien,
    ).split('|');
    expect(own).not.toContain('chien');
    expect(parent).toContain(' chien ');
    expect(parent).toContain('=dog;');
  });

  it('requête : articles ignorés, pluriels simples ramenés au singulier, doublons retirés', () => {
    const { terms, compact } = parseSearchQuery("Les Cochons d'Inde cochons");
    expect(terms.map((t) => t.stem)).toEqual(['cochon', 'inde']);
    expect(compact).toContain('lescochonsdindecochons');
    expect(parseSearchQuery('  ').terms).toEqual([]);
    // Un article seul reste cherchable plutôt que de tout renvoyer.
    expect(parseSearchQuery('la').terms.map((t) => t.word)).toEqual(['la']);
  });

  it.each([
    ['Felis catus', 'cat'],
    ['Canis lupus familiaris', 'dog'],
    ['Pantherophis guttatus', 'snake'],
    ['Lasiodora parahybana', 'spider'],
  ])('%s appartient au groupe %s', (latin, group) => {
    expect(speciesGroup(latin, null)).toBe(group);
  });
});

describe('Liste de l’Union (règlement 2016/1141)', () => {
  it.each([
    'Trachemys scripta elegans',
    'Lithobates catesbeianus',
    'Procyon lotor',
    'Nasua nasua',
    'Xenopus laevis',
  ])('%s y figure', (latin) => {
    expect(euInvasiveNotice(latin)?.url).toMatch(/^https:\/\/eur-lex/);
  });
  it.each(['Felis catus', 'Trachemys', 'Testudo hermanni', '', null])(
    '%s n’y figure pas',
    (latin) => {
      expect(euInvasiveNotice(latin)).toBeNull();
    },
  );
});

describe('Fiches retirées', () => {
  it('chaque ancien identifiant mène à une fiche conservée', () => {
    for (const [id, { keptId }] of Object.entries(RETIRED_SPECIES)) {
      expect(currentSpeciesId(Number(id))).toBe(keptId);
      expect(keptId in RETIRED_SPECIES).toBe(false);
    }
    expect(currentSpeciesId(5287871)).toBe(5287871);
  });
});
