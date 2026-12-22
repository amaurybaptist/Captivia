/**
 * Recherche du catalogue (ESPECES-01, 02, 07) et migration 20261222120000.
 * Prérequis : DATABASE_URL pointe vers une base migrée ET seedée.
 */
import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import * as request from 'supertest';
import { buildSearchText } from '../src/species/species-search';
import {
  isBreedId,
  scientificNameVariants,
} from '../src/species/species-parent';
import { createTestApp } from './utils/create-app';

jest.setTimeout(60000);

interface Hit {
  key: number;
  canonicalName: string;
  scientificName: string;
  category: string;
}
interface Found {
  results: Hit[];
  total: number;
  source: string;
  suggestions?: Hit[];
}

describe('Recherche du catalogue', () => {
  let app: INestApplication;
  let url: string;
  const prisma = new PrismaClient();
  const find = async (q: string, extra = ''): Promise<Found> =>
    (
      await request(url)
        .get(`/species/search?q=${encodeURIComponent(q)}${extra}`)
        .expect(200)
    ).body as Found;

  beforeAll(async () => {
    ({ app, url } = await createTestApp());
  });
  afterAll(async () => {
    await prisma.$disconnect();
    if (app) await app.close();
  });

  it.each([
    ['chien', 5287871],
    ['Chiens', 5287871],
    ['chat', 5281802],
    ['lapin', 5283399],
    ['cochon dinde', 5281775],
    ["cochon d'inde", 5281775],
    ['COCHONS D’INDE', 5281775],
    ['poisson rouge', 5210786],
    ['perruche ondulee', 5347054],
    ['furet', 5282447],
    ['dog', 5287871],
    ['Kaninchen', 5283399],
    ['gatti', 5281802],
    ['conejo', 5283399],
    ['cão', 5287871],
  ])('« %s » : l’animal courant en premier', async (q, id) => {
    const { results } = await find(q);
    expect(results[0]?.key).toBe(id);
  });

  it('tous les mots sont exigés, dans n’importe quel ordre', async () => {
    const { results, total } = await find('allemand berger');
    expect(results[0].canonicalName).toBe('Berger allemand');
    expect(total).toBeLessThan(10);
  });

  it('un groupe rend ses espèces : « serpent » n’amène que des serpents', async () => {
    const { results } = await find('serpent', '&limit=50');
    expect(results.length).toBeGreaterThan(5);
    expect(new Set(results.map((r) => r.category))).toEqual(
      new Set(['reptile']),
    );
  });

  it('« ara » n’amène ni araignée ni mot qui le contient au milieu', async () => {
    const { results } = await find('ara', '&limit=50');
    expect(results.length).toBeGreaterThan(0);
    expect(results.filter((r) => r.category === 'arachnide')).toEqual([]);
  });

  it('mot inconnu : liste vide, sans espèce GBIF ; faute de frappe : nom approchant', async () => {
    const none = await find('zzqwxk');
    expect(none).toMatchObject({ results: [], total: 0, source: 'profile' });
    const typo = await find('labradro');
    expect(typo.results).toEqual([]);
    expect(typo.suggestions?.map((s) => s.canonicalName).join()).toMatch(
      /Labrador/,
    );
  });

  it('GET /species/ids : fiches à indexer, dans une seule réponse mise en cache', async () => {
    const res = await request(url).get('/species/ids').expect(200);
    const ids = res.body as { id: number }[];
    expect(ids.length).toBeGreaterThan(500);
    expect(ids.map((i) => i.id)).toContain(5287871);
    expect(res.headers['cache-control']).toContain('max-age=3600');
  });

  it('GET /species/:id : noms par langue, contenu français signalé, ancien identifiant suivi', async () => {
    const res = await request(url)
      .get('/species/5287871?locale=de')
      .expect(200);
    const body = res.body as {
      names: Record<string, string>;
      gbifKey: number | null;
    };
    expect(body.names.de).toBe('Haushund');
    const old = await request(url).get('/species/5296842').expect(200);
    expect((old.body as { key: number }).key).toBe(5296756);
  });

  it('la migration écrit le même texte de recherche que le code (sans les noms des autres langues)', async () => {
    // Rejoue en transaction annulée la partie « 7. Texte de recherche » sur la base de test.
    const sql = fs.readFileSync(
      path.resolve(
        __dirname,
        '../prisma/migrations/20261222120000_species_reviews_and_search/migration.sql',
      ),
      'utf-8',
    );
    const statements = splitSql(
      sql.slice(
        sql.indexOf('-- 7. Texte'),
        sql.indexOf('DROP FUNCTION pg_temp.has_source'),
      ),
    );
    const rollback = new Error('annulée');
    let rows: { speciesId: number; searchText: string }[] = [];
    await prisma
      .$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe('DELETE FROM "SpeciesName"');
          await tx.$executeRawUnsafe(
            `UPDATE "SpeciesProfile" SET "searchText" = ''`,
          );
          for (const s of statements) await tx.$executeRawUnsafe(s);
          rows = await tx.speciesProfile.findMany({
            select: { speciesId: true, searchText: true },
          });
          throw rollback;
        },
        { timeout: 50000 },
      )
      .catch((e) => {
        if (e !== rollback) throw e;
      });
    const species = await prisma.speciesProfile.findMany({
      orderBy: { speciesId: 'asc' },
    });
    const byLatin = new Map<string, (typeof species)[number]>();
    for (const s of species) {
      if (isBreedId(s.speciesId)) continue;
      for (const v of scientificNameVariants(s.scientificName))
        if (!byLatin.has(v)) byLatin.set(v, s);
    }
    const sqlText = new Map(rows.map((r) => [r.speciesId, r.searchText]));
    const different = species.filter((s) => {
      const parent = isBreedId(s.speciesId)
        ? scientificNameVariants(s.scientificName)
            .map((v) => byLatin.get(v))
            .find(Boolean)
        : undefined;
      return sqlText.get(s.speciesId) !== buildSearchText(s, parent);
    });
    expect(different.map((s) => s.commonNameFr)).toEqual([]);
  });
});

/** Coupe un script SQL en instructions (les corps de fonction sont entre $$). */
function splitSql(sql: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inBody = false;
  for (const line of sql.split('\n')) {
    if (!inBody && line.trim().startsWith('--')) continue;
    current += `${line}\n`;
    if ((line.match(/\$\$/g) ?? []).length % 2 === 1) inBody = !inBody;
    if (!inBody && line.trimEnd().endsWith(';')) {
      parts.push(current);
      current = '';
    }
  }
  if (current.trim()) parts.push(current);
  return parts;
}
