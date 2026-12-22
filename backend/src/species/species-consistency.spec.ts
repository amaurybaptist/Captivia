import * as fs from 'fs';
import * as path from 'path';
import { readCorrections } from '../../prisma/apply-corrections';
import {
  checkFoods,
  checkSheets,
  checkStudio,
  checkWild,
  dangerGroup,
  readAdultLengths,
  readSpace,
  readStudio,
  readWild,
  type DangerItem,
  type Finding,
  type Sheet,
} from '../../prisma/species-consistency';

const ENRICHMENT = path.resolve(__dirname, '../../prisma/enrichment');
const readJson = <T>(file: string) =>
  JSON.parse(fs.readFileSync(path.join(ENRICHMENT, file), 'utf-8')) as T;

const studio = {
  id: 'python',
  scientificName: 'Python regius',
  minimum: { width: 120, depth: 60, height: 60, litres: null },
  social: { mode: 'solitary' },
  air: { nightMin: 21, coolMin: 24, baskingMax: 32 },
};
const sheet = (over: Partial<Sheet> = {}): Sheet => ({
  speciesId: 1,
  commonNameFr: 'Python royal',
  scientificName: 'Python regius',
  category: 'reptile',
  ...over,
});
const dangers: DangerItem[] = [
  {
    id: 'avocado',
    kind: 'food',
    names: { fr: 'Avocat' },
    species: [
      { group: 'bird', level: 'dangerous' },
      { group: 'dog', level: 'caution' },
    ],
  },
  {
    id: 'allium',
    kind: 'food',
    names: { fr: 'Oignon, ail, poireau (cru ou cuit)' },
    species: [{ group: 'bird', level: 'dangerous' }],
  },
  {
    id: 'potato',
    kind: 'food',
    names: { fr: 'Pomme de terre crue' },
    aliases: { fr: ['patate'] },
    species: [{ group: 'bird', level: 'dangerous' }],
  },
];
const bird = (name: string) =>
  checkFoods(
    sheet({ category: 'oiseau', recommendedFoods: [{ name }] }),
    dangers,
  );

describe('Cohérence d’une fiche avec l’atelier d’habitat', () => {
  it('accepte une fiche dans les bornes', () => {
    const habitat = {
      tempMin: 24,
      tempMax: 32,
      minSpaceSize: 'Au moins 120 × 60 × 60 cm.',
    };
    expect(
      checkStudio(
        sheet({ habitat, behavior: { sociability: 'solitaire' } }),
        studio,
      ),
    ).toEqual([]);
  });

  it('signale température, dimensions, compagnie et taille contraires', () => {
    const errors = checkStudio(
      sheet({
        habitat: {
          tempMin: 15,
          tempMax: 32,
          minSpaceSize: 'Au moins 120 × 40 × 40 cm.',
        },
        behavior: {
          sociability: 'grégaire',
          generalBehavior: 'Il mesure de 4 à 5 m.',
        },
      }),
      studio,
      { id: 'python', adultLengthCm: { min: 109, max: 136 } },
    );
    expect(errors.map((e) => e.split(' ')[0])).toEqual([
      'température',
      'dimensions',
      'compagnie',
      'taille',
    ]);
  });

  it('lit volumes, dimensions et longueurs comme ils sont écrits', () => {
    expect(readSpace('Un aquarium de 1 000 litres')).toEqual({
      litres: 1000,
      dimensions: null,
    });
    expect(
      readSpace('100 litres, puis 2 litres par demi-centimètre').litres,
    ).toBe(100);
    expect(readSpace('1,2 × 0,6 m au sol').dimensions).toEqual([120, 60]);
    expect(readAdultLengths('Il grimpe jusqu’à 5 m.')).toEqual([]);
    expect(readAdultLengths('Il atteint 1,5 m.')).toEqual([150]);
  });
});

describe('Aliments conseillés et liste des dangers', () => {
  it('refuse un aliment dangereux pour ce groupe', () => {
    expect(bird('Avocat mûr')).toEqual([
      expect.objectContaining({ level: 'error' }),
    ]);
    expect(bird('Poireaux')).toHaveLength(1);
  });

  it('ne confond ni la patate douce, ni une mise en garde, ni un autre mot', () => {
    expect(bird('Patate douce cuite')).toEqual([]);
    expect(bird('Fruits, jamais d’avocat')).toEqual([]);
    expect(bird('Maille de coton')).toEqual([]);
  });

  it('avertit seulement quand la liste dit « à surveiller »', () => {
    const dog = sheet({
      scientificName: 'Canis lupus familiaris',
      category: 'mammifère',
      recommendedFoods: [{ name: 'Avocat' }],
    });
    expect(checkFoods(dog, dangers)).toEqual([
      expect.objectContaining({ level: 'warning' }),
    ]);
  });

  it('ne rattache un mammifère inconnu à aucun groupe', () => {
    expect(dangerGroup('Lutra lutra', 'mammifère')).toBeNull();
    expect(dangerGroup('Cavia porcellus', 'mammifère')).toBe('rodent');
  });
});

describe('Fiche d’un animal sauvage', () => {
  const wild = (over: Partial<Sheet>) =>
    checkWild(sheet({ scientificName: 'Caracal caracal', ...over }));

  it('accepte la description de la nature', () => {
    expect(
      wild({
        recommendedFoods: [{ name: 'Rongeurs' }],
        habitat: { habitatType: 'libre', minSpaceSize: 'Savanes sèches.' },
        behavior: { generalBehavior: 'Il chasse la nuit.' },
      }),
    ).toEqual([]);
  });

  it('refuse un enclos, un aliment du commerce et une remarque de captivité', () => {
    expect(
      wild({
        recommendedFoods: [{ name: 'Régime complet du commerce' }],
        habitat: { habitatType: 'enclos' },
        behavior: { generalBehavior: 'Agressif en captivité.' },
      }),
    ).toHaveLength(3);
  });

  it('ne concerne que les espèces de la liste', () => {
    const cat = sheet({ habitat: { habitatType: 'enclos' } });
    const none = { species: [] };
    expect(checkSheets([cat], none, [])).toEqual([]);
    expect(
      checkSheets([cat], none, [], new Set(['python regius'])),
    ).toHaveLength(1);
  });
});

describe('Lots de fiches et corrections du dépôt', () => {
  it('aucun lot J ne contredit l’atelier ni la nature d’un animal sauvage', () => {
    const files = fs
      .readdirSync(path.join(ENRICHMENT, 'out'))
      .filter((f) => /^J\d+\.json$/.test(f));
    const names = new Map(
      files
        .flatMap((f) =>
          readJson<
            Array<{
              speciesId: number;
              scientificName: string;
              category: string;
            }>
          >(`in/${f}`),
        )
        .map((s) => [s.speciesId, s]),
    );
    const sheets = files
      .flatMap((f) =>
        readJson<
          Array<
            {
              speciesId: number;
              feeding?: Pick<Sheet, 'recommendedFoods'> | null;
            } & Pick<Sheet, 'habitat' | 'behavior'>
          >
        >(`out/${f}`),
      )
      .map((e) =>
        sheet({
          ...names.get(e.speciesId),
          speciesId: e.speciesId,
          recommendedFoods: e.feeding?.recommendedFoods ?? null,
          habitat: e.habitat ?? null,
          behavior: e.behavior ?? null,
        }),
      );
    expect(files.length).toBeGreaterThan(0);
    expect(checkSheets(sheets, readStudio(), [], readWild())).toEqual<
      Finding[]
    >([]);
  });

  it('chaque valeur corrigée porte sa preuve et ses sources', () => {
    const proofs = readJson<
      Array<{
        speciesId: number;
        evidence: Array<{ field: string; quote: string; url: string }>;
      }>
    >('verify/CORR.json');
    for (const { speciesId, section, set, was } of readCorrections()) {
      if (!set) continue; // section retirée : rien d’affirmé
      // Tout champ écrit est d’abord comparé : une retouche n’est jamais écrasée sans le dire.
      for (const field of Object.keys(set).filter((k) => k !== 'sources'))
        expect({ speciesId, field, was: field in was }).toEqual({
          speciesId,
          field,
          was: true,
        });
      const evidence =
        proofs.find((p) => p.speciesId === speciesId)?.evidence ?? [];
      const urls = (set.sources as Array<{ url: string }>).map((s) => s.url);
      expect(Object.keys(was).length).toBeGreaterThan(0);
      // Une valeur retirée, « milieu de vie » et « variable » n'affirment rien : pas de preuve à donner.
      const claims = Object.entries(set).filter(
        ([k, v]) =>
          k !== 'sources' &&
          v !== null &&
          v !== 'libre' &&
          v !== 'variable' &&
          !(Array.isArray(v) && !v.length),
      );
      for (const [field] of claims) {
        const found = evidence.filter((e) =>
          e.field.startsWith(`${section}.${field}`),
        );
        expect({ speciesId, field, proved: found.length > 0 }).toEqual({
          speciesId,
          field,
          proved: true,
        });
        for (const e of found) expect(urls).toContain(e.url);
      }
    }
  });
});
