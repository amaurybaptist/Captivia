import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Logger } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';

/** Écrit dans `dist/` par `scripts/embed-migrations.mjs` : l'image d'exécution n'a pas `prisma/`. */
const MANIFEST_PATH = join(__dirname, '..', '..', 'migrations.json');
const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations');

/** Migrations attendues par ce code, ou null si elles sont inconnues (exécution hors build). */
export function readExpectedMigrations(
  manifestPath = MANIFEST_PATH,
  migrationsDir = MIGRATIONS_DIR,
): string[] | null {
  if (existsSync(manifestPath)) {
    return JSON.parse(readFileSync(manifestPath, 'utf8')) as string[];
  }
  if (!existsSync(migrationsDir)) return null;
  return readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/**
 * Migrations attendues et absentes de la base. L'inverse est normal et ignoré : revenir à la
 * version précédente du code sur une base déjà migrée doit rester possible.
 */
export async function findMissingMigrations(
  prisma: Pick<PrismaClient, '$queryRaw'>,
  expected: string[],
): Promise<string[]> {
  const [{ present }] = await prisma.$queryRaw<{ present: boolean }[]>`
    SELECT to_regclass('_prisma_migrations') IS NOT NULL AS present`;
  if (!present) return expected;
  const rows = await prisma.$queryRaw<{ migration_name: string }[]>`
    SELECT migration_name FROM _prisma_migrations
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
  const applied = new Set(rows.map((row) => row.migration_name));
  return expected.filter((name) => !applied.has(name));
}

export class MissingMigrationsError extends Error {
  constructor(readonly missing: string[]) {
    super(
      `Base en retard sur le code : ${missing.length} migration(s) non appliquée(s) (${missing.join(', ')}). ` +
        'Lancez `npx prisma migrate deploy` avec l’URL directe, puis redéployez (docs/DEPLOY.md § 3.3).',
    );
    this.name = 'MissingMigrationsError';
  }
}

/**
 * En production, refuse de démarrer sur une base en retard : Render garde alors la version
 * précédente en service, au lieu de publier un code dont les requêtes échoueraient.
 */
export async function assertMigrationsApplied(
  prisma: Pick<PrismaClient, '$queryRaw'>,
  logger: Pick<Logger, 'log' | 'warn'>,
  {
    production = process.env.NODE_ENV === 'production',
    expected = readExpectedMigrations(),
  }: { production?: boolean; expected?: string[] | null } = {},
): Promise<void> {
  if (!expected) {
    logger.warn(
      'Liste des migrations introuvable : base non vérifiée (npm run build la génère).',
    );
    return;
  }
  let missing: string[];
  try {
    missing = await findMissingMigrations(prisma, expected);
  } catch {
    // Base injoignable : /health/ready le signale déjà, inutile d'accuser les migrations.
    logger.warn('Migrations non vérifiées : la base ne répond pas.');
    return;
  }
  if (missing.length === 0) {
    logger.log(`Base à jour : ${expected.length} migrations appliquées.`);
    return;
  }
  const error = new MissingMigrationsError(missing);
  if (production) throw error;
  logger.warn(error.message);
}
