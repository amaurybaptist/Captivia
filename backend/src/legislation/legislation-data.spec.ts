import {
  legislationRows,
  readLegislationFiles,
} from '../../prisma/import-legislation';
import * as fs from 'fs';
import {
  DOC,
  missingExcerpts,
  withTextsList,
} from '../../scripts/check-legislation';
import { BREED_RULES, REGIMES } from './legislation-entry';

const files = readLegislationFiles();

describe('Fichiers prisma/legislation', () => {
  it('couvre les pays annoncés', () => {
    expect(files.map((f) => f.country)).toEqual([
      'BE-BRU',
      'BE-VLG',
      'BE-WAL',
      'CH',
      'DE',
      'ES',
      'EU',
      'FR',
      'GB',
      'IT',
      'LU',
      'PT',
    ]);
  });

  it('docs/LEGISLATION.md liste les textes de ces fichiers', () => {
    const doc = fs.readFileSync(DOC, 'utf-8');
    expect(withTextsList(doc, files)).toBe(doc);
  });

  describe.each(files.map((f) => [f.country, f] as const))('%s', (_, file) => {
    it('date, adresse et empreinte de chaque texte cité', () => {
      expect(file.checkedOn).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(file.authority.url).toMatch(/^https:\/\//);
      const cited = new Set(Object.values(file.excerpts).map((e) => e.text));
      for (const text of file.texts) {
        expect(cited).toContain(text.id);
        expect(text.url).toMatch(/^https:\/\//);
        expect(text.version).toMatch(/^\d{4}-\d\d-\d\d$/);
        expect(text.sha256).toMatch(/^[0-9a-f]{64}$/);
      }
    });

    it('chaque règle cite un texte, et une seule entrée par espèce', () => {
      expect(new Set(file.entries.map((e) => e.speciesId)).size).toBe(
        file.entries.length,
      );
      const uncited = file.entries.filter(
        (e) => e.regime && e.refs.length === 0,
      );
      expect(uncited.map((e) => e.scientificName)).toEqual([]);
      expect(() => legislationRows(file)).not.toThrow();
      for (const breed of file.breedRules) {
        expect(BREED_RULES).toContain(breed.rule);
        expect(breed.refs.length).toBeGreaterThan(0);
      }
    });

    it('un régime connu, un seuil quand il en faut un, une raison quand il manque', () => {
      const wrong = file.entries.filter((e) => {
        if (e.regime === null) return !e.reasonCode;
        if (!REGIMES.includes(e.regime)) return true;
        return (e.regime === 'free_up_to') !== Boolean(e.freeUpTo);
      });
      expect(wrong.map((e) => e.scientificName)).toEqual([]);
    });

    it('rien n’est présenté comme relu', () => {
      expect(
        legislationRows(file).every((row) => row.details.needsReview),
      ).toBe(true);
    });
  });
});

describe('missingExcerpts', () => {
  const [file] = files;
  const text = file.texts[0];
  const own = Object.values(file.excerpts).filter((e) => e.text === text.id);

  it('retrouve un extrait malgré la mise en page, et signale celui qui a changé', () => {
    const page = own.map((e) => e.quote.replace(/ /g, '\n  ')).join('\n');
    expect(missingExcerpts(file, text, page)).toEqual([]);
    expect(missingExcerpts(file, text, 'autre texte')).toHaveLength(own.length);
  });
});
