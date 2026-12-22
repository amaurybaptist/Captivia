/**
 * CORRECTIONS SOURCÉES — remplace une valeur fausse déjà en base (prisma/enrichment/corrections.json).
 *
 * L'import n'écrase jamais une section sourcée : une erreur y resterait. Ici, chaque correction nomme
 * la valeur attendue (`was`) et la nouvelle (`set`). Elle ne s'applique que si TOUTES les valeurs
 * attendues sont encore en place : un texte retouché depuis n'est jamais écrasé, et rejouer ne change
 * rien. Les preuves (citation et page) sont dans enrichment/verify/CORR.json.
 *
 * Usage : depuis backend/ : npx ts-node prisma/apply-corrections.ts (appelé aussi par seed-prod.ts).
 */
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { isDeepStrictEqual } from 'util';
import { hasValidTemperatureRange } from '../src/species/habitat-validation';

type Values = Record<string, unknown>;
export interface Correction {
  speciesId: number;
  section: 'feeding' | 'habitat' | 'behavior' | 'health';
  reason: string;
  was: Values;
  /** null : la section entière est retirée, faute de source sérieuse. */
  set: Values | null;
}
export interface CorrectionReport {
  applied: number;
  already: number;
  /** Section absente, ou valeur changée depuis : rien n'est écrit. */
  skipped: string[];
}

const FILE = path.resolve(__dirname, 'enrichment', 'corrections.json');

export const readCorrections = (file = FILE) => JSON.parse(fs.readFileSync(file, 'utf-8')) as Correction[];

const matches = (row: Values, values: Values) => Object.entries(values).every(([key, value]) => isDeepStrictEqual(row[key] ?? null, value));

export async function applyCorrections(prisma: PrismaClient, corrections = readCorrections()): Promise<CorrectionReport> {
  const report: CorrectionReport = { applied: 0, already: 0, skipped: [] };
  for (const { speciesId, section, was, set } of corrections) {
    const where = { speciesId_locale: { speciesId, locale: 'fr' } };
    // Les quatre modèles partagent la même clé ; Prisma ne sait pas typer leur union.
    const table = {
      feeding: prisma.speciesFeeding,
      habitat: prisma.speciesHabitat,
      behavior: prisma.speciesBehavior,
      health: prisma.speciesHealthContent,
    }[section] as unknown as {
      findUnique(args: { where: typeof where }): Promise<Values | null>;
      update(args: { where: typeof where; data: Values }): Promise<unknown>;
      delete(args: { where: typeof where }): Promise<unknown>;
    };
    const row = await table.findUnique({ where });
    const label = `[${speciesId}] ${section}`;
    if (!row && !set) report.already++;
    else if (!row) report.skipped.push(`${label} : section absente`);
    else if (set && matches(row, set)) report.already++;
    else if (!matches(row, was)) report.skipped.push(`${label} : valeur changée depuis, laissée telle quelle`);
    else if (!set) {
      await table.delete({ where });
      report.applied++;
    } else {
      const next = { ...row, ...set } as { tempMin?: number | null; tempMax?: number | null };
      if (section === 'habitat' && !hasValidTemperatureRange(next.tempMin ?? null, next.tempMax ?? null)) {
        throw new Error(`${label} : plage de température invalide`);
      }
      await table.update({ where, data: set });
      report.applied++;
    }
  }
  return report;
}

if (require.main === module) {
  const prisma = new PrismaClient();
  applyCorrections(prisma)
    .then((r) => {
      console.log(`Corrections : ${r.applied} appliquée(s), ${r.already} déjà en place`);
      for (const s of r.skipped) console.log(`⚠️  ${s}`);
    })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
