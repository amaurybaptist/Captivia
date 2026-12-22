/**
 * COHÉRENCE DES FICHES — une fiche ne contredit ni l'atelier d'habitat ni la liste des aliments
 * dangereux. Lit la base et compare ; n'écrit rien.
 *
 *  - atelier (docs/HABITAT-SOURCES.json) : températures, volume et dimensions, compagnie, taille adulte ;
 *  - dangers (docs/DANGERS-SOURCES.json, lot « dangers ») : aucun aliment conseillé n'y est classé
 *    dangereux pour ce groupe d'animaux ; « prudence » donne un avertissement. Fichier absent :
 *    contrôle non fait, et dit ;
 *  - animaux sauvages (frontend/src/content/wild-species.ts) : ni enclos, ni aliment d'élevage, ni
 *    remarque de captivité dans ce que leur fiche affiche.
 *
 * Usage : depuis backend/ : npx ts-node prisma/species-consistency.ts [--dangers <fichier>]
 * Code de sortie 1 s'il reste une contradiction.
 */
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

type Range = [min: number, max: number];
interface Dimensions {
  width?: number | null;
  depth?: number | null;
  height?: number | null;
  litres?: number | null;
}
export interface StudioSpecies {
  id: string;
  scientificName: string;
  synonyms?: string[];
  minimum?: Dimensions | null;
  social?: { mode?: string | null } | null;
  water?: { tempMin?: number | null; tempMax?: number | null } | null;
  air?: Record<string, unknown> | null;
}
export interface AdultSize {
  id: string;
  adultLengthCm?: { min?: number | null; max?: number | null } | null;
}
export interface DangerItem {
  id: string;
  kind: string;
  names: { fr: string };
  aliases?: { fr?: string[] };
  species: Array<{ group: string; level: string }>;
}
export interface Sheet {
  speciesId: number;
  commonNameFr: string;
  scientificName: string;
  category: string;
  description?: string | null;
  recommendedFoods?: Array<{ name?: string | null }> | null;
  habitat?: { habitatType?: string | null; tempMin?: number | null; tempMax?: number | null; minSpaceSize?: string | null } | null;
  behavior?: { sociability?: string | null; generalBehavior?: string | null } | null;
}
export interface Finding {
  speciesId: number;
  name: string;
  level: 'error' | 'warning';
  message: string;
}

/** Écart toléré : deux sources sérieuses arrondissent rarement au même degré. */
const TEMP_TOLERANCE = 2;

const numbers = (values: unknown[]) => values.filter((v): v is number => typeof v === 'number');

/** Plage la plus large admise par l'atelier : l'eau pour un aquatique, sinon de la nuit au point chaud. */
export function studioTemperature(species: StudioSpecies): Range | null {
  const { water, air } = species;
  const values = numbers(
    water?.tempMin != null
      ? [water.tempMin, water.tempMax]
      : ['nightMin', 'coolMin', 'warmMin', 'coolMax', 'warmMax', 'baskingMax'].map((k) => air?.[k]),
  );
  return values.length ? [Math.min(...values), Math.max(...values)] : null;
}

const toNumber = (text: string) => Number(text.replace(/[\s  ]/g, '').replace(',', '.'));

/** Volume et dimensions (cm) écrits dans « Espace requis ». Plusieurs volumes : le plus petit, celui du minimum. */
export function readSpace(text: string): { litres: number | null; dimensions: number[] | null } {
  const litres = [...text.matchAll(/(\d[\d\s  ]*(?:,\d+)?)\s*(?:l|litres?)(?!\p{L})(?!\s+(?:par|de plus))/giu)].map((m) => toNumber(m[1]));
  const box = /(\d+(?:,\d+)?)\s*(cm|m)?\s*[×x]\s*(\d+(?:,\d+)?)\s*(cm|m)?(?:\s*[×x]\s*(\d+(?:,\d+)?)\s*(cm|m)?)?/iu.exec(text);
  if (!box) return { litres: litres.length ? Math.min(...litres) : null, dimensions: null };
  const unit = (box[6] ?? box[4] ?? box[2] ?? 'cm').toLowerCase();
  const dimensions = [box[1], box[3], box[5]].filter(Boolean).map((v) => toNumber(v) * (unit === 'm' ? 100 : 1));
  return { litres: litres.length ? Math.min(...litres) : null, dimensions };
}

/** Taille adulte annoncée (« mesure 10 cm », « atteint 1,5 m »), en centimètres. */
export function readAdultLengths(text: string): number[] {
  return [...text.matchAll(/(?:mesur\p{L}*|attei\p{L}*|longueur)\s[^.\d]{0,25}(\d+(?:,\d+)?)(?:\s*(?:à|-|–)\s*(\d+(?:,\d+)?))?\s*(cm|m|mètres?|centimètres?)(?!\p{L})(?!\s*(?:[²³×x]|de\s+(?:haut|profond)))/giu)].map(
    (m) => toNumber(m[2] ?? m[1]) * (/^m/i.test(m[3]) ? 100 : 1),
  );
}

export function checkStudio(sheet: Sheet, studio: StudioSpecies, adult?: AdultSize): string[] {
  const errors: string[] = [];
  const range = studioTemperature(studio);
  const { tempMin, tempMax, minSpaceSize } = sheet.habitat ?? {};
  if (range && tempMin != null && tempMax != null && (tempMin < range[0] - TEMP_TOLERANCE || tempMax > range[1] + TEMP_TOLERANCE)) {
    errors.push(`température ${tempMin}–${tempMax} °C, atelier ${range[0]}–${range[1]} °C`);
  }
  if (minSpaceSize && studio.minimum) {
    const { litres, dimensions } = readSpace(minSpaceSize);
    const wanted = studio.minimum;
    if (litres != null && wanted.litres && litres < wanted.litres * 0.9) errors.push(`volume ${litres} L, atelier ${wanted.litres} L au moins`);
    const sides = numbers([wanted.width, wanted.depth, wanted.height]).sort((a, b) => b - a);
    const given = [...(dimensions ?? [])].sort((a, b) => b - a);
    if (given.length && given.length >= sides.length && sides.some((side, i) => given[i] < side * 0.95)) {
      errors.push(`dimensions ${given.join(' × ')} cm, atelier ${sides.join(' × ')} cm au moins`);
    }
  }
  const sociability = sheet.behavior?.sociability;
  const mode = studio.social?.mode;
  if (mode === 'solitary' && sociability === 'grégaire') errors.push('compagnie : grégaire, atelier « seul »');
  if ((mode === 'group' || mode === 'colony') && sociability === 'solitaire') errors.push('compagnie : solitaire, atelier « en groupe »');
  const { min, max } = adult?.adultLengthCm ?? {};
  for (const length of readAdultLengths([sheet.description, sheet.behavior?.generalBehavior].filter(Boolean).join(' '))) {
    if (max != null && length > max * 1.5) errors.push(`taille ${length} cm, atelier ${max} cm au plus`);
    if (min != null && length < min * 0.5) errors.push(`taille ${length} cm, atelier ${min} cm au moins`);
  }
  return errors;
}

const RODENTS = /^(cavia|mesocricetus|phodopus|rattus|mus|meriones|chinchilla|octodon|tamias|sciurus|micromys|dolichotis|hydrochoerus)\b/;

/** Groupe de la liste des dangers dont relève l'animal ; null : aucun groupe ne le couvre. */
export function dangerGroup(scientificName: string, category: string): string | null {
  const latin = scientificName.toLowerCase();
  if (/^canis\b/.test(latin)) return 'dog';
  if (/^felis catus\b/.test(latin)) return 'cat';
  if (/^equus\b/.test(latin)) return 'horse';
  if (/^oryctolagus\b/.test(latin)) return 'rabbit';
  if (/^mustela putorius\b/.test(latin)) return 'ferret';
  if (RODENTS.test(latin)) return 'rodent';
  return { oiseau: 'bird', reptile: 'reptile', poisson: 'fish', insecte: 'invertebrate', arachnide: 'invertebrate' }[category] ?? null;
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe').replace(/’/g, "'").toLowerCase();

/** « Oignon, ail, poireau (cru) » → chaque nom, sans les précisions entre parenthèses. */
const termsOf = (item: DangerItem) =>
  [...item.names.fr.replace(/\([^)]*\)/g, '').split(/,| et | ou /), ...(item.aliases?.fr ?? [])].map((t) => fold(t).trim()).filter((t) => t.length >= 3);

/** Mots d'un danger qui désignent aussi un aliment ordinaire. */
const AMBIGUOUS = new Set(['pois', 'bleu', 'creme', 'glace', 'compost', 'cola', 'vin', 'the']);

export function checkFoods(sheet: Sheet, dangers: DangerItem[]): Array<Pick<Finding, 'level' | 'message'>> {
  const group = dangerGroup(sheet.scientificName, sheet.category);
  if (!group) return [];
  const found: Array<Pick<Finding, 'level' | 'message'>> = [];
  for (const food of sheet.recommendedFoods ?? []) {
    // « sans pépins », « jamais d’avocat » : la mise en garde n'est pas un conseil.
    const name = fold(food.name ?? '').replace(/patates? douces?/g, ' ').replace(/\b(?:sans|jamais|sauf|hors|pas)\b[^,;.]*/g, ' ');
    for (const item of dangers) {
      if (item.kind !== 'food') continue;
      const level = item.species.find((s) => s.group === group)?.level;
      if (level !== 'dangerous' && level !== 'caution') continue;
      const term = termsOf(item).find((t) => !AMBIGUOUS.has(t) && new RegExp(`(?<![\\p{L}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|x)?(?![\\p{L}])`, 'u').test(name));
      if (term) {
        found.push({
          level: level === 'dangerous' ? 'error' : 'warning',
          message: `aliment conseillé « ${food.name} » : « ${item.names.fr} » est classé ${level === 'dangerous' ? 'dangereux' : 'à surveiller'}`,
        });
      }
    }
  }
  return found;
}

const CAPTIVE = /captivit|commerce|granul|surgel|congel|conserve|manipulation|terrarium|enclos|voliere|aquarium|vers? de farine|poussins? d'un jour|\bcuite?s?\b/;

/** Ce que la fiche d'un animal sauvage affiche décrit la nature, jamais un élevage. */
export function checkWild(sheet: Sheet): string[] {
  const { habitat, behavior } = sheet;
  const errors = habitat && habitat.habitatType !== 'libre' ? [`habitat « ${habitat.habitatType} » pour un animal sauvage`] : [];
  if (habitat?.habitatType === 'libre' && !habitat.minSpaceSize) errors.push('milieu de vie non décrit');
  for (const text of [...(sheet.recommendedFoods ?? []).map((f) => f.name), habitat?.habitatType === 'libre' ? habitat.minSpaceSize : null, behavior?.generalBehavior]) {
    if (text && CAPTIVE.test(fold(text))) errors.push(`texte d'élevage pour un animal sauvage : « ${text} »`);
  }
  return errors;
}

export function checkSheets(
  sheets: Sheet[],
  studio: { species: StudioSpecies[]; adultSizes?: AdultSize[] },
  dangers: DangerItem[],
  wild: ReadonlySet<string> = new Set(),
): Finding[] {
  const byName = new Map(studio.species.flatMap((s) => [s.scientificName, ...(s.synonyms ?? [])].map((n) => [n.toLowerCase(), s] as const)));
  return sheets.flatMap((sheet) => {
    const match = byName.get(sheet.scientificName.toLowerCase());
    const base = { speciesId: sheet.speciesId, name: sheet.commonNameFr };
    return [
      ...(match ? checkStudio(sheet, match, studio.adultSizes?.find((a) => a.id === match.id)) : []).map((message) => ({ ...base, level: 'error' as const, message })),
      ...(wild.has(sheet.scientificName.toLowerCase()) ? checkWild(sheet) : /^Dans la nature/.test(sheet.habitat?.minSpaceSize ?? '') ? ['décrit dans la nature, mais absent des animaux sauvages'] : []).map((message) => ({ ...base, level: 'error' as const, message })),
      ...checkFoods(sheet, dangers).map((f) => ({ ...base, ...f })),
    ];
  });
}

const DOCS = path.resolve(__dirname, '../../docs');

export function readStudio(file = path.join(DOCS, 'HABITAT-SOURCES.json')) {
  return JSON.parse(fs.readFileSync(file, 'utf-8')) as { species: StudioSpecies[]; adultSizes: AdultSize[] };
}

/** Noms latins, en minuscules, des animaux que l'app présente comme sauvages. */
export const readWild = () =>
  new Set(
    [...fs.readFileSync(path.join(DOCS, '../frontend/src/content/wild-species.ts'), 'utf-8').matchAll(/'([A-Z][a-z]+ [a-z]+(?: [a-z]+)?)'/g)].map((m) => m[1].toLowerCase()),
  );

/** null : la liste des dangers n'est pas encore dans le dépôt. */
export function readDangers(file = path.join(DOCS, 'DANGERS-SOURCES.json')): DangerItem[] | null {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as { foods: DangerItem[] }).foods : null;
}

export async function loadSheets(prisma: PrismaClient): Promise<Sheet[]> {
  const profiles = await prisma.speciesProfile.findMany({ select: { speciesId: true, commonNameFr: true, scientificName: true, category: true, description: true } });
  const [feeding, habitat, behavior] = await Promise.all([
    prisma.speciesFeeding.findMany({ where: { locale: 'fr' } }),
    prisma.speciesHabitat.findMany({ where: { locale: 'fr' } }),
    prisma.speciesBehavior.findMany({ where: { locale: 'fr' } }),
  ]);
  const index = <T extends { speciesId: number }>(rows: T[]) => new Map(rows.map((r) => [r.speciesId, r]));
  const [f, h, b] = [index(feeding), index(habitat), index(behavior)] as const;
  return profiles.map((p) => ({
    ...p,
    recommendedFoods: (f.get(p.speciesId)?.recommendedFoods as Sheet['recommendedFoods']) ?? null,
    habitat: h.get(p.speciesId) ?? null,
    behavior: b.get(p.speciesId) ?? null,
  }));
}

if (require.main === module) {
  const prisma = new PrismaClient();
  const i = process.argv.indexOf('--dangers');
  const dangers = readDangers(i > 0 ? process.argv[i + 1] : undefined);
  loadSheets(prisma)
    .then((sheets) => {
      const findings = checkSheets(sheets, readStudio(), dangers ?? [], readWild());
      if (!dangers) console.log('Aliments dangereux : liste absente, contrôle non fait.');
      for (const x of findings) console.log(`${x.level === 'error' ? '✗' : '·'} [${x.speciesId}] ${x.name} : ${x.message}`);
      const errors = findings.filter((x) => x.level === 'error').length;
      console.log(`${sheets.length} fiches, ${errors} contradiction(s), ${findings.length - errors} avertissement(s)`);
      process.exitCode = errors ? 1 : 0;
    })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
