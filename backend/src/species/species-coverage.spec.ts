import {
  missingSections,
  renderCoverage,
  SECTIONS,
  type Row,
} from '../../prisma/species-coverage';

const row = (over: Partial<Row>): Row => ({
  speciesId: 1,
  name: 'Furet',
  scientificName: 'Mustela putorius furo',
  category: 'mammifère',
  wild: false,
  photo: true,
  present: [...SECTIONS],
  ...over,
});

describe('Tableau de couverture des fiches', () => {
  it('ne demande pas la santé à un animal sauvage', () => {
    const present: Row['present'] = ['alimentation', 'habitat', 'comportement'];
    expect(missingSections(row({ wild: true, present }))).toEqual([]);
    expect(missingSections(row({ present }))).toEqual(['santé']);
  });

  it('compte les fiches complètes, partielles et vides, et donne la raison connue', () => {
    const text = renderCoverage(
      [
        row({}),
        row({
          speciesId: 2,
          name: 'Loutre',
          present: ['habitat'],
          photo: false,
        }),
        row({ speciesId: 3, name: 'Lama', wild: true, present: [] }),
      ],
      { 2: 'Page fermée.' },
    );
    expect(text).toContain('| Mammifères | 3 | 1 | 1 | 1 | 2 |');
    expect(text).toContain('| Total | 3 | 1 | 1 | 1 | 2 |');
    expect(text).toMatch(/Loutre .*Page fermée\./);
    expect(text).toMatch(/Lama .*Aucune source admise trouvée\./);
  });
});
