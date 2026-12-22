/**
 * IMPORT ENRICHMENT — comble les onglets manquants des fiches existantes à partir
 * des lots produits par le pipeline d'enrichissement (prisma/enrichment/out/*.json,
 * voir prisma/enrichment/CONTRACT.md).
 *
 * Règles (sûres pour la production, idempotentes) :
 *  - seuls les lots accompagnés d'un rapport de vérification (enrichment/verify/) sont importés ;
 *  - une section déjà sourcée n'est jamais écrasée ; une section sans aucune source est remplacée ;
 *  - ne renseigne `description` / `sourceUrl` que si la fiche n'en a pas ;
 *  - une section n'est importée que si elle est valide (énumérations autorisées, champs
 *    obligatoires, aucun texte plus long que la limite) ET sourcée par au moins une page précise :
 *    une URL réduite à un nom de domaine ne prouve rien et est refusée ;
 *  - les fiches dont le speciesId n'existe pas sont ignorées ;
 *  - `lastReviewedAt` n'est posé que si le rapport verify/<LOT>.json porte un `reviewedAt`
 *    explicite : la date d'un fichier n'est pas une relecture.
 *
 * Usage : depuis backend/ : npx ts-node prisma/import-enrichment.ts
 * Appelé aussi à la fin de seed-prod.ts.
 */
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { BREED_ID_MIN, findParentSpecies } from '../src/species/species-parent';
import { checkDietCompatibility } from './validation';
import { hasReproductionFacts, hasValidTemperatureRange } from '../src/species/habitat-validation';
import { hasImportableFeedingFacts } from '../src/species/feeding-validation';

type Source = { type?: string; url?: string; title?: string };
type Json = Record<string, unknown>;

const HABITAT_TYPES = ['libre', 'cage', 'terrarium', 'aquarium', 'enclos', 'volière'];
const COST = ['faible', 'moyen', 'élevé'];
const SOCIABILITY = ['solitaire', 'grégaire', 'semi-grégaire'];
const DIFFICULTY = ['débutant', 'intermédiaire', 'expert'];
const MEAL_FREQ = ['daily', 'every_2_days', 'weekly', 'variable'];
const LEGAL_STATUS = ['allowed', 'permit_required', 'prohibited'];
const BREEDING = ['facile', 'modere', 'avance'];
const MAX_TEXT = 800;

export interface EnrichmentReport {
  files: number;
  entries: number;
  created: Record<string, number>;
  skipped: string[];
  /** Fiches dont `lastReviewedAt` a été posé ou avancé. */
  reviewed: number;
}

function parseDate(v: unknown): Date | null {
  if (typeof v !== 'string' || !v.trim()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Date de relecture d'une fiche d'après le rapport `verify/<LOT>.json` : `reviewedAt` de l'entrée
 * portant ce speciesId, sinon celui du rapport (objet `{ reviewedAt, entries }`), sinon null.
 */
export function reviewDateFor(reportPath: string, speciesId: number): Date | null {
  let report: unknown;
  try {
    report = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
  } catch {
    return null;
  }
  const entries: unknown[] = Array.isArray(report) ? report : isObj(report) && Array.isArray(report.entries) ? report.entries : [];
  const entry = entries.find((r) => isObj(r) && r.speciesId === speciesId);
  return (isObj(entry) ? parseDate(entry.reviewedAt) : null) ?? (isObj(report) ? parseDate(report.reviewedAt) : null);
}

function isObj(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Texte trop long : la section est refusée, jamais coupée au milieu d'une phrase. */
class TextTooLong extends Error {}

function str(v: unknown, max = MAX_TEXT): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (!s) return undefined;
  if (s.length > max) throw new TextTooLong(`texte de ${s.length} caractères (${max} au plus) : « ${s.slice(0, 40)}… »`);
  return s;
}

/** Synonymes fréquents produits par les rédacteurs → valeurs autorisées. */
function normDifficulty(v: string | undefined): string | undefined {
  if (!v) return v;
  const k = v.toLowerCase();
  if (['avance', 'avancé', 'difficile', 'confirmé'].includes(k)) return 'expert';
  if (['facile', 'debutant'].includes(k)) return 'débutant';
  if (['modere', 'modéré', 'moyen', 'intermediaire'].includes(k)) return 'intermédiaire';
  return v;
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function int(v: unknown): number | null {
  const n = num(v);
  return n === null ? null : Math.round(n);
}

/** URLs vérifiées mortes (404/410) lors de l'audit des liens : jamais retenues comme source. */
let DEAD_URLS = new Set<string>();

/** Garde les pages https précises : ni nom de domaine seul, ni « ... », ni lien mort. */
function cleanSources(v: unknown): Source[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .map((s) => ({ type: str(s.type, 40), url: str(s.url, 500), title: str(s.title, 200) }))
    .filter((s) => !!s.url && /^https:\/\/[^\s/]+\.[^\s/]+\/\S+$/.test(s.url) && !s.url.includes('...') && !DEAD_URLS.has(s.url));
}

function list<T>(v: unknown, map: (o: Json) => T | null): T[] {
  return Array.isArray(v) ? v.filter(isObj).map(map).filter((x): x is T => x !== null) : [];
}

/** Section à écrire : absente, ou présente sans aucune source (elle est alors retirée d'abord). */
async function needsSection(current: { sources: unknown } | null, remove: () => Promise<unknown>): Promise<boolean> {
  if (!current) return true;
  if (Array.isArray(current.sources) && current.sources.length > 0) return false;
  await remove();
  return true;
}

export async function importEnrichment(
  prisma: PrismaClient,
  dir = path.resolve(__dirname, 'enrichment', 'out'),
): Promise<EnrichmentReport> {
  const report: EnrichmentReport = { files: 0, entries: 0, created: {}, skipped: [], reviewed: 0 };
  if (!fs.existsSync(dir)) return report;
  const deadPath = path.join(dir, '..', 'dead-urls.json');
  if (fs.existsSync(deadPath)) {
    DEAD_URLS = new Set(JSON.parse(fs.readFileSync(deadPath, 'utf-8')) as string[]);
  }
  // Garde-fou : seuls les lots contre-vérifiés (rapport verify/<LOT>.json, voir VERIFY.md)
  // sont importés. Un lot produit mais non vérifié n'atteint jamais la base.
  const verifyDir = path.join(dir, '..', 'verify');
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
    .filter((f) => fs.existsSync(path.join(verifyDir, f)))
    .sort();

  const bump = (k: string) => (report.created[k] = (report.created[k] ?? 0) + 1);
  const skip = (id: number, why: string) => report.skipped.push(`[${id}] ${why}`);
  const totalCreated = () => Object.values(report.created).reduce((a, b) => a + b, 0);

  for (const file of files) {
    let entries: unknown;
    try {
      entries = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8'));
    } catch {
      report.skipped.push(`${file}: JSON invalide`);
      continue;
    }
    if (!Array.isArray(entries)) continue;
    report.files++;

    for (const e of entries) {
      if (!isObj(e) || typeof e.speciesId !== 'number') continue;
      const speciesId = e.speciesId;
      report.entries++;
      const createdBefore = totalCreated();
      const profile = await prisma.speciesProfile.findUnique({
        where: { speciesId },
        select: { description: true, sourceUrl: true },
      });
      if (!profile) {
        skip(speciesId, 'fiche inexistante');
        continue;
      }
      const where = { speciesId_locale: { speciesId, locale: 'fr' } };
      const section = async (name: string, write: () => Promise<void>) => {
        try {
          await write();
        } catch (err) {
          if (!(err instanceof TextTooLong)) throw err;
          skip(speciesId, `${name} : ${err.message}`);
        }
      };

      // Description (uniquement si absente, et sourcée) : le texte et sa source vont ensemble.
      await section('description', async () => {
        const description = str(e.description, 500);
        const sourceUrl = str(e.sourceUrl, 500);
        if (description && !profile.description && sourceUrl?.startsWith('https://')) {
          await prisma.speciesProfile.update({ where: { speciesId }, data: { description, sourceUrl } });
          bump('description');
        }
      });

      // Alimentation
      if (isObj(e.feeding) && (await needsSection(await prisma.speciesFeeding.findUnique({ where }), () => prisma.speciesFeeding.delete({ where })))) await section('feeding', async () => {
        const f = e.feeding as Json;
        const foods = list(f.recommendedFoods, (o) =>
          str(o.name, 200) ? { name: str(o.name, 200), frequency: str(o.frequency, 150) ?? '', notes: str(o.notes, 300) } : null,
        );
        const avoid = list(f.foodsToAvoid, (o) =>
          str(o.name, 200) ? { name: str(o.name, 200), reason: str(o.reason, 300) ?? '' } : null,
        );
        const sources = cleanSources(f.sources);
        const dietType = str(f.dietType, 40);
        const meal = str(f.mealFrequency, 20);
        // B1 — race : régime compatible avec l'espèce parente (jamais un modèle d'un autre animal).
        let dietError: string | null = null;
        if (dietType && speciesId >= BREED_ID_MIN) {
          const parent = await findParentSpecies(prisma, speciesId);
          const parentFeeding = parent ? await prisma.speciesFeeding.findUnique({ where: { speciesId_locale: { speciesId: parent.speciesId, locale: 'fr' } } }) : null;
          dietError = checkDietCompatibility(parent?.scientificName ?? '', dietType, parentFeeding?.dietType);
        }
        if (dietError) skip(speciesId, dietError);
        else if (hasImportableFeedingFacts({
          dietType: dietType ?? null,
          recommendedFoodsCount: foods.length,
          sourceCount: sources.length,
          hasValidMealFrequency: !!meal && MEAL_FREQ.includes(meal),
        })) {
          await prisma.speciesFeeding.create({
            data: { speciesId, locale: 'fr', dietType: dietType!, recommendedFoods: foods as never, foodsToAvoid: avoid as never, mealFrequency: meal!, specificNeeds: str(f.specificNeeds), sources: sources as never },
          });
          bump('feeding');
        } else skip(speciesId, 'feeding invalide ou non sourcé');
      });

      // Habitat
      if (isObj(e.habitat) && (await needsSection(await prisma.speciesHabitat.findUnique({ where }), () => prisma.speciesHabitat.delete({ where })))) await section('habitat', async () => {
        const h = e.habitat as Json;
        const sources = cleanSources(h.sources);
        const habitatType = str(h.habitatType, 20);
        const cost = str(h.costEstimate, 20);
        const tempMin = num(h.tempMin);
        const tempMax = num(h.tempMax);
        const minSpaceSize = str(h.minSpaceSize, 400);
        const lightNeeds = str(h.lightNeeds);
        const activityEnrichment = str(h.activityEnrichment);
        if (
          (!habitatType || HABITAT_TYPES.includes(habitatType)) && (!cost || COST.includes(cost)) &&
          hasValidTemperatureRange(tempMin, tempMax) && sources.length
        ) {
          await prisma.speciesHabitat.create({
            data: { speciesId, locale: 'fr', habitatType, tempMin, tempMax, humidityMin: num(h.humidityMin), humidityMax: num(h.humidityMax), minSpaceSize, lightNeeds, activityEnrichment, hygieneNotes: str(h.hygieneNotes), costEstimate: cost ?? null, sources: sources as never },
          });
          bump('habitat');
        } else skip(speciesId, 'habitat invalide ou non sourcé');
      });

      // Comportement
      if (isObj(e.behavior) && (await needsSection(await prisma.speciesBehavior.findUnique({ where }), () => prisma.speciesBehavior.delete({ where })))) await section('behavior', async () => {
        const b = e.behavior as Json;
        const sources = cleanSources(b.sources);
        const general = str(b.generalBehavior);
        const soc = str(b.sociability, 20);
        const diff = normDifficulty(str(b.difficultyLevel, 20));
        // La colonne est obligatoire : une sociabilité non prouvée s'écrit vide, et la fiche ne l'affiche pas.
        if (general && (!soc || SOCIABILITY.includes(soc)) && (!diff || DIFFICULTY.includes(diff)) && sources.length) {
          await prisma.speciesBehavior.create({
            data: { speciesId, locale: 'fr', generalBehavior: general, sociability: soc ?? '', difficultyLevel: diff, compatibilityWithChildren: str(b.compatibilityWithChildren), compatibilityWithOtherAnimals: str(b.compatibilityWithOtherAnimals), sources: sources as never },
          });
          bump('behavior');
        } else skip(speciesId, 'behavior invalide ou non sourcé');
      });

      // Santé
      if (isObj(e.health) && (await needsSection(await prisma.speciesHealthContent.findUnique({ where }), () => prisma.speciesHealthContent.delete({ where })))) await section('health', async () => {
        const h = e.health as Json;
        const sources = cleanSources(h.sources);
        const diseases = list(h.diseases, (o) =>
          str(o.name, 150)
            ? { name: str(o.name, 150), symptoms: str(o.symptoms, 400) ?? '', prevention: str(o.prevention, 400) ?? '', whenToConsult: str(o.whenToConsult, 300) ?? '' }
            : null,
        );
        if (diseases.length >= 1 && sources.length) {
          await prisma.speciesHealthContent.create({
            data: { speciesId, locale: 'fr', diseases: diseases as never, sources: sources as never },
          });
          bump('health');
        } else skip(speciesId, 'health invalide ou non sourcé');
      });

      // Législation (France)
      if (isObj(e.legislation)) await section('legislation', async () => {
        const l = e.legislation as Json;
        const country = str(l.country, 2) ?? 'FR';
        const status = str(l.status, 20);
        const sources = cleanSources(l.sources);
        const exists = await prisma.speciesLegislation.findUnique({ where: { speciesId_country: { speciesId, country } } });
        if (!exists) {
          if (status && LEGAL_STATUS.includes(status) && sources.length) {
            const d = isObj(l.details) ? l.details : {};
            await prisma.speciesLegislation.create({
              data: {
                speciesId,
                country,
                status,
                details: {
                  citesAppendix: str(d.citesAppendix, 60) ?? null,
                  euAnnex: str(d.euAnnex, 60) ?? null,
                  permits: Array.isArray(d.permits) ? d.permits.filter((x) => typeof x === 'string').slice(0, 10) : [],
                  restrictions: Array.isArray(d.restrictions) ? d.restrictions.filter((x) => typeof x === 'string').slice(0, 10) : [],
                  // Contenu issu du pipeline d'enrichissement : statut légal à faire valider par un humain.
                  needsReview: true,
                } as never,
                sources: sources.map((s) => s.url as string),
              },
            });
            bump('legislation');
          } else skip(speciesId, 'legislation invalide ou non sourcée');
        }
      });

      // Reproduction
      if (isObj(e.reproduction) && (await needsSection(await prisma.speciesReproduction.findUnique({ where }), () => prisma.speciesReproduction.delete({ where })))) await section('reproduction', async () => {
        const r = e.reproduction as Json;
        const sources = cleanSources(r.sources);
        const diff = str(r.breedingDifficulty, 20);
        const hasData = hasReproductionFacts(r);
        if (hasData && sources.length && (!diff || BREEDING.includes(diff))) {
          await prisma.speciesReproduction.create({
            data: {
              speciesId,
              locale: 'fr',
              season: str(r.season, 120),
              gestationDays: int(r.gestationDays),
              incubationDays: int(r.incubationDays),
              litterSizeMin: int(r.litterSizeMin),
              litterSizeMax: int(r.litterSizeMax),
              sexualMaturityMonths: int(r.sexualMaturityMonths),
              breedingDifficulty: diff ?? null,
              notes: str(r.notes),
              sources: sources as never,
            },
          });
          bump('reproduction');
        } else skip(speciesId, 'reproduction invalide ou non sourcée');
      });

      // La fiche a reçu du contenu et le lot porte une date de relecture : on la reprend, sans
      // jamais reculer.
      const reviewedAt = reviewDateFor(path.join(verifyDir, file), speciesId);
      if (reviewedAt && totalCreated() > createdBefore) {
        const { count } = await prisma.speciesProfile.updateMany({
          where: { speciesId, OR: [{ lastReviewedAt: null }, { lastReviewedAt: { lt: reviewedAt } }] },
          data: { lastReviewedAt: reviewedAt },
        });
        report.reviewed += count;
      }
    }
  }
  return report;
}

if (require.main === module) {
  const prisma = new PrismaClient();
  importEnrichment(prisma)
    .then((r) => {
      console.log(`📚 Enrichissement : ${r.files} lots, ${r.entries} fiches lues, ${r.reviewed} fiches datées`, r.created);
      if (r.skipped.length) console.log(`⚠️  ${r.skipped.length} sections ignorées (non valides ou non sourcées)`);
    })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
