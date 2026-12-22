/**
 * IMPORT NAMES — noms des espèces et des races en anglais, espagnol, allemand, italien et portugais
 * (table SpeciesName), depuis prisma/species-names.json. Provenance et relecture : prisma/names/README.md.
 *
 * Idempotent : les noms du fichier sont écrits, ceux qui n'y figurent plus sont retirés, puis le
 * texte de recherche des fiches est recalculé.
 *
 * Usage : npm run seed:names (depuis backend/) ; appelé aussi à la fin de seed-prod.ts.
 */
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { refreshSearchText } from '../src/species/species-search-index';

export const NAME_LOCALES = ['en', 'es', 'de', 'it', 'pt'] as const;
type NameLocale = (typeof NAME_LOCALES)[number];

interface NamesFile {
  species: {
    speciesId: number;
    names: Partial<Record<NameLocale, string>>;
    sourceUrl: string;
    sources?: Partial<Record<NameLocale, string>>;
  }[];
}

export interface NamesImportResult {
  written: number;
  removed: number;
  /** Noms de fiches absentes de la base. */
  skipped: number;
  searchTextUpdated: number;
}

export function readNamesFile(file = path.resolve(__dirname, 'species-names.json')): NamesFile {
  return JSON.parse(fs.readFileSync(file, 'utf-8')) as NamesFile;
}

export async function importNames(prisma: PrismaClient, data: NamesFile = readNamesFile()): Promise<NamesImportResult> {
  const known = new Set((await prisma.speciesProfile.findMany({ select: { speciesId: true } })).map((p) => p.speciesId));
  const wanted = new Map<string, { speciesId: number; locale: string; name: string; sourceUrl: string }>();
  let skipped = 0;
  for (const entry of data.species) {
    for (const locale of NAME_LOCALES) {
      const name = entry.names[locale]?.trim();
      const sourceUrl = entry.sources?.[locale] ?? entry.sourceUrl;
      if (!name || name.length > 120 || !sourceUrl.startsWith('https://')) continue;
      if (!known.has(entry.speciesId)) {
        skipped++;
        continue;
      }
      wanted.set(`${entry.speciesId}|${locale}`, { speciesId: entry.speciesId, locale, name, sourceUrl });
    }
  }
  const current = await prisma.speciesName.findMany();
  // Un nom corrigé est retiré puis recréé : un seul chemin d'écriture, par lots.
  const stale = current.filter((row) => {
    const next = wanted.get(`${row.speciesId}|${row.locale}`);
    if (next?.name === row.name && next.sourceUrl === row.sourceUrl) {
      wanted.delete(`${row.speciesId}|${row.locale}`);
      return false;
    }
    return true;
  });
  const rows = [...wanted.values()];
  await prisma.$transaction([
    ...chunk(stale, 500).map((part) =>
      prisma.speciesName.deleteMany({ where: { OR: part.map(({ speciesId, locale }) => ({ speciesId, locale })) } }),
    ),
    ...chunk(rows, 500).map((part) => prisma.speciesName.createMany({ data: part })),
  ]);
  return { written: rows.length, removed: stale.length, skipped, searchTextUpdated: await refreshSearchText(prisma) };
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

if (require.main === module) {
  const prisma = new PrismaClient();
  importNames(prisma)
    .then((r) => console.log(`Noms : ${r.written} écrits, ${r.removed} remplacés ou retirés, ${r.skipped} sans fiche ; ${r.searchTextUpdated} textes de recherche recalculés`))
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
