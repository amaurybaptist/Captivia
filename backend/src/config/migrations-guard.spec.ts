import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MissingMigrationsError,
  assertMigrationsApplied,
  readExpectedMigrations,
} from './migrations-guard';

const EXPECTED = ['20260101000000_init', '20260201000000_agenda'];

function database(applied: string[] | null) {
  const queryRaw = jest.fn();
  if (applied === null) queryRaw.mockResolvedValueOnce([{ present: false }]);
  else {
    queryRaw
      .mockResolvedValueOnce([{ present: true }])
      .mockResolvedValueOnce(
        applied.map((migration_name) => ({ migration_name })),
      );
  }
  return { $queryRaw: queryRaw } as never;
}

describe('assertMigrationsApplied', () => {
  const logger = { log: jest.fn(), warn: jest.fn() };
  const options = { production: true, expected: EXPECTED };

  beforeEach(() => jest.clearAllMocks());

  it('laisse démarrer une base à jour', async () => {
    await assertMigrationsApplied(database(EXPECTED), logger, options);
    expect(logger.log).toHaveBeenCalledTimes(1);
  });

  it('laisse démarrer la version précédente du code sur une base déjà migrée', async () => {
    await expect(
      assertMigrationsApplied(
        database([...EXPECTED, '20260301000000_suivante']),
        logger,
        options,
      ),
    ).resolves.toBeUndefined();
  });

  it('refuse de démarrer en production si une migration manque, en la nommant', async () => {
    await expect(
      assertMigrationsApplied(database([EXPECTED[0]]), logger, options),
    ).rejects.toThrow(/20260201000000_agenda/);
  });

  it('refuse aussi une base jamais migrée', async () => {
    await expect(
      assertMigrationsApplied(database(null), logger, options),
    ).rejects.toBeInstanceOf(MissingMigrationsError);
  });

  it('hors production : avertit sans bloquer', async () => {
    await assertMigrationsApplied(database([]), logger, {
      ...options,
      production: false,
    });
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('base injoignable : n’accuse pas les migrations', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    } as never;
    await assertMigrationsApplied(prisma, logger, options);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });
});

describe('readExpectedMigrations', () => {
  let dir: string;
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'captivia-migrations-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('préfère la liste embarquée au build', () => {
    writeFileSync(join(dir, 'migrations.json'), JSON.stringify(EXPECTED));
    expect(
      readExpectedMigrations(join(dir, 'migrations.json'), join(dir, 'aucun')),
    ).toEqual(EXPECTED);
  });

  it('sinon lit les dossiers de prisma/migrations, sans migration_lock.toml', () => {
    EXPECTED.forEach((name) => mkdirSync(join(dir, name)));
    writeFileSync(join(dir, 'migration_lock.toml'), '');
    expect(readExpectedMigrations(join(dir, 'aucun.json'), dir)).toEqual(
      EXPECTED,
    );
  });

  it('rend null quand rien ne permet de savoir', () => {
    expect(
      readExpectedMigrations(join(dir, 'aucun.json'), join(dir, 'aucun')),
    ).toBeNull();
  });
});
