/**
 * IMPORT LEGISLATION — ce que les textes officiels prévoient pour un particulier, par espèce et par
 * pays (table SpeciesLegislation), depuis prisma/legislation/<PAYS>.json. Textes, dates et contrôle
 * des citations : docs/LEGISLATION.md.
 *
 * Idempotent. Une ligne relue par une personne (`details.needsReview === false`) n'est jamais
 * touchée ; les autres lignes sont remplacées par le contenu des fichiers, ou retirées.
 *
 * Usage : npm run seed:legislation (depuis backend/) ; appelé aussi par seed-prod.ts.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import type {
  BreedRuleCode,
  LegalCitation,
  LegislationDetails,
  Regime,
  RegimeRule,
} from '../src/legislation/legislation-entry';

export interface LegalText {
  id: string;
  title: string;
  url: string;
  lang: string;
  version: string;
  openedFrom: string;
  /** Empreinte du texte ouvert (blancs normalisés), pour repérer une nouvelle version. */
  sha256: string;
  lastAmendedBy?: string | null;
}

export interface LegislationEntry extends RegimeRule {
  speciesId: number;
  scientificName: string;
  variants: (RegimeRule & { code: string; refs: string[] })[];
  conditions: string[];
  refs: string[];
  /** Pourquoi aucun régime n'est donné. */
  reasonCode?: string | null;
  reason?: string | null;
  /** Question à faire trancher par un juriste. */
  doubt?: string | null;
  euAnnex?: string | null;
  citesAppendix?: string | null;
  annexNote?: string | null;
}

export interface BreedRule {
  speciesId: number;
  name: string;
  rule: BreedRuleCode;
  summaryFr: string;
  refs: string[];
  doubt?: string | null;
}

export interface LegislationFile {
  country: string;
  checkedOn: string;
  authority: { name: string; url: string };
  texts: LegalText[];
  /** `url` et `version` : adresse et date de l'article même, quand elles existent. */
  excerpts: Record<
    string,
    {
      text: string;
      article: string;
      quote: string;
      url?: string;
      version?: string;
    }
  >;
  entries: LegislationEntry[];
  breedRules: BreedRule[];
  notOpened: { title: string; url: string; why: string }[];
}

export interface LegislationRow {
  speciesId: number;
  country: string;
  status: 'allowed' | 'permit_required' | 'prohibited';
  details: LegislationDetails;
  sources: string[];
}

export interface LegislationImportResult {
  written: number;
  unchanged: number;
  removed: number;
  /** Lignes relues par une personne, laissées telles quelles. */
  kept: number;
  /** Entrées sans fiche en base. */
  skipped: number;
}

const DATA_DIR = path.resolve(__dirname, 'legislation');

/** Statut de la colonne historique ; l'écran lit `details.regime`, plus précis. */
const STATUS: Record<Regime, LegislationRow['status']> = {
  domestic: 'allowed',
  free: 'allowed',
  free_up_to: 'allowed',
  declaration: 'permit_required',
  authorisation: 'permit_required',
  trade_rules: 'permit_required',
  prohibited: 'prohibited',
};

export function readLegislationFiles(dir = DATA_DIR): LegislationFile[] {
  return fs
    .readdirSync(dir)
    .filter((name) => /^[A-Z]{2}(-[A-Z]{3})?\.json$/.test(name))
    .sort()
    .map(
      (name) =>
        JSON.parse(
          fs.readFileSync(path.join(dir, name), 'utf-8'),
        ) as LegislationFile,
    );
}

const rule = ({
  regime,
  freeUpTo,
  declarationUpTo,
  above,
}: RegimeRule): RegimeRule => ({
  regime,
  freeUpTo: freeUpTo ?? null,
  declarationUpTo: declarationUpTo ?? null,
  above: above ?? null,
});

/**
 * Lignes d'un fichier. Une entrée sans régime ne donne une ligne que si elle cite un texte. La colonne
 * `status` n'admet pas l'absence de réponse : elle prend alors la valeur prudente, et l'API ne la
 * publie pas avant relecture.
 */
export function legislationRows(file: LegislationFile): LegislationRow[] {
  const texts = new Map(file.texts.map((text) => [text.id, text]));
  const cite = (ref: string): LegalCitation => {
    const excerpt = file.excerpts[ref];
    const text = excerpt && texts.get(excerpt.text);
    if (!text)
      throw new Error(`${file.country} : extrait « ${ref} » introuvable`);
    return {
      article: excerpt.article,
      quote: excerpt.quote,
      lang: text.lang,
      text: {
        title: text.title,
        url: excerpt.url ?? text.url,
        version: excerpt.version ?? text.version,
      },
    };
  };
  const base = {
    needsReview: true,
    checkedOn: file.checkedOn,
    authority: file.authority,
  };
  const row = (
    speciesId: number,
    regime: Regime | null,
    details: LegislationDetails,
    citations: LegalCitation[],
  ): LegislationRow => ({
    speciesId,
    country: file.country,
    status: regime ? STATUS[regime] : 'permit_required',
    details,
    sources: [...new Set(citations.map((c) => c.text.url))],
  });

  const rows = file.entries.flatMap((entry) => {
    const citations = [
      ...new Set([...entry.refs, ...entry.variants.flatMap((v) => v.refs)]),
    ].map(cite);
    if (!entry.regime && citations.length === 0) return [];
    const details: LegislationDetails = {
      ...base,
      ...rule(entry),
      variants: entry.variants.map((v) => ({ code: v.code, ...rule(v) })),
      conditions: entry.conditions,
      citations,
      reasonCode: entry.reasonCode ?? null,
      ambiguous: Boolean(entry.doubt),
      euAnnex: entry.euAnnex ?? null,
      citesAppendix: entry.citesAppendix ?? null,
      annexNote: entry.annexNote ?? null,
    };
    return [row(entry.speciesId, entry.regime, details, citations)];
  });
  const breeds = file.breedRules.map((breed) => {
    const citations = breed.refs.map(cite);
    const details: LegislationDetails = {
      ...base,
      ...rule({ regime: null }),
      variants: [],
      conditions: [],
      citations: [],
      ambiguous: Boolean(breed.doubt),
      breedRule: { rule: breed.rule, citations },
    };
    return row(
      breed.speciesId,
      breed.rule === 'prohibited' ? 'prohibited' : 'authorisation',
      details,
      citations,
    );
  });
  return [...rows, ...breeds];
}

const keyOf = (row: { speciesId: number; country: string }) =>
  `${row.speciesId}|${row.country}`;

/** JSON à clés triées : jsonb ne conserve pas l'ordre des clés. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
}

export async function importLegislation(
  prisma: PrismaClient,
  files: LegislationFile[] = readLegislationFiles(),
): Promise<LegislationImportResult> {
  const known = new Set(
    (await prisma.speciesProfile.findMany({ select: { speciesId: true } })).map(
      (p) => p.speciesId,
    ),
  );
  const all = files.flatMap(legislationRows);
  const wanted = new Map(
    all
      .filter((row) => known.has(row.speciesId))
      .map((row) => [keyOf(row), row]),
  );
  const result: LegislationImportResult = {
    written: 0,
    unchanged: 0,
    removed: 0,
    kept: 0,
    skipped: all.length - wanted.size,
  };

  const stale: string[] = [];
  for (const row of await prisma.speciesLegislation.findMany()) {
    const next = wanted.get(keyOf(row));
    if (
      (row.details as { needsReview?: unknown } | null)?.needsReview === false
    ) {
      result.kept++;
      wanted.delete(keyOf(row));
    } else if (
      next &&
      next.status === row.status &&
      canonical(next.details) === canonical(row.details) &&
      canonical(next.sources) === canonical(row.sources)
    ) {
      result.unchanged++;
      wanted.delete(keyOf(row));
    } else {
      if (!next) result.removed++;
      stale.push(row.id);
    }
  }
  const rows = [...wanted.values()];
  result.written = rows.length;
  await prisma.$transaction([
    ...chunk(stale, 1000).map((ids) =>
      prisma.speciesLegislation.deleteMany({ where: { id: { in: ids } } }),
    ),
    ...chunk(rows, 200).map((part) =>
      prisma.speciesLegislation.createMany({
        data: part.map((row) => ({
          ...row,
          details: row.details as unknown as Prisma.InputJsonValue,
        })),
      }),
    ),
  ]);
  return result;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
}

if (require.main === module) {
  const prisma = new PrismaClient();
  importLegislation(prisma)
    .then((r) =>
      console.log(
        `Réglementation : ${r.written} écrites, ${r.unchanged} inchangées, ${r.removed} retirées, ${r.kept} relues conservées, ${r.skipped} sans fiche`,
      ),
    )
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
