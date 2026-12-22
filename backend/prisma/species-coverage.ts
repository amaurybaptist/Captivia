/**
 * COUVERTURE DES FICHES — écrit docs/COUVERTURE-FICHES.md d'après la base : par groupe, combien de
 * fiches complètes, partielles ou vides, et ce qui manque à chacune. N'écrit rien en base.
 *
 * Une section compte seulement si elle a une source. Santé : non demandée à un animal sauvage, dont la
 * fiche ne donne aucun conseil de soin. Son habitat compte s'il décrit la nature, pas un enclos. Les raisons connues d'un vide sont dans enrichment/vides.json.
 *
 * Usage : depuis backend/, base à jour : npx ts-node prisma/species-coverage.ts
 */
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { BREED_ID_MIN } from '../src/species/species-parent';
import { readWild } from './species-consistency';

export const SECTIONS = ['alimentation', 'habitat', 'comportement', 'santé'] as const;
export type Section = (typeof SECTIONS)[number];
export interface Row {
  speciesId: number;
  name: string;
  scientificName: string;
  category: string;
  wild: boolean;
  photo: boolean;
  present: Section[];
}

const GROUPS: Record<string, string> = {
  mammifère: 'Mammifères',
  oiseau: 'Oiseaux',
  reptile: 'Reptiles',
  amphibien: 'Amphibiens',
  poisson: 'Poissons',
  insecte: 'Insectes et autres invertébrés',
  arachnide: 'Arachnides',
};

export const missingSections = (row: Row): Section[] =>
  SECTIONS.filter((s) => !(s === 'santé' && row.wild) && !row.present.includes(s));

export function renderCoverage(rows: Row[], reasons: Record<string, string>): string {
  const groups = Object.entries(GROUPS).map(([category, label]) => {
    const own = rows.filter((r) => r.category === category);
    const missing = own.map(missingSections);
    const required = (r: Row) => SECTIONS.length - (r.wild ? 1 : 0);
    return {
      label,
      total: own.length,
      complete: missing.filter((m) => !m.length).length,
      empty: own.filter((r, i) => missing[i].length === required(r)).length,
      photos: own.filter((r) => r.photo).length,
    };
  });
  const all = groups.reduce(
    (sum, g) => ({ label: 'Total', total: sum.total + g.total, complete: sum.complete + g.complete, empty: sum.empty + g.empty, photos: sum.photos + g.photos }),
    { label: 'Total', total: 0, complete: 0, empty: 0, photos: 0 },
  );
  const line = (g: typeof all) => `| ${g.label} | ${g.total} | ${g.complete} | ${g.total - g.complete - g.empty} | ${g.empty} | ${g.photos} |`;
  const open = rows.filter((r) => missingSections(r).length).sort((a, b) => a.category.localeCompare(b.category, 'fr') || a.name.localeCompare(b.name, 'fr'));
  const noPhoto = rows.filter((r) => !r.photo).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return [
    '# Couverture des fiches espèces',
    '',
    '> Tableau écrit par `backend/prisma/species-coverage.ts` d’après la base. Ne pas modifier à la main :',
    '> relancer `npx ts-node prisma/species-coverage.ts` depuis `backend/`.',
    '',
    'Une section compte si elle a au moins une source. La santé n’est pas demandée aux animaux sauvages :',
    'leur fiche décrit la nature, pas des soins, et leur habitat compte s’il est leur milieu de vie.',
    'Les races ne sont pas comptées, elles reprennent leur espèce.',
    '',
    '| Groupe | Espèces | Complètes | Partielles | Vides | Avec photo |',
    '|---|---:|---:|---:|---:|---:|',
    ...groups.map(line),
    line(all),
    '',
    '## Ce qui manque',
    '',
    ...(open.length
      ? ['| Espèce | Sections absentes | Pourquoi |', '|---|---|---|', ...open.map((r) => `| ${r.name} (*${r.scientificName}*) | ${missingSections(r).join(', ')} | ${reasons[r.speciesId] ?? 'Aucune source admise trouvée.'} |`)]
      : ['Rien.']),
    '',
    '## Espèces sans photo',
    '',
    noPhoto.length ? noPhoto.map((r) => `${r.name} (*${r.scientificName}*)`).join(', ') + '.' : 'Aucune.',
    '',
  ].join('\n');
}

const REPO = path.resolve(__dirname, '../..');
const latinIn = (file: string, pattern: RegExp) =>
  new Set([...fs.readFileSync(path.join(REPO, 'frontend/src/content', file), 'utf-8').matchAll(pattern)].map((m) => m[1].toLowerCase()));

async function main(prisma: PrismaClient) {
  const where = { locale: 'fr', speciesId: { lt: BREED_ID_MIN } };
  const select = { speciesId: true, sources: true } as const;
  const [profiles, ...sections] = await Promise.all([
    prisma.speciesProfile.findMany({ where: { speciesId: { lt: BREED_ID_MIN } }, select: { speciesId: true, commonNameFr: true, scientificName: true, category: true } }),
    prisma.speciesFeeding.findMany({ where, select }),
    prisma.speciesHabitat.findMany({ where, select: { ...select, habitatType: true, minSpaceSize: true } }),
    prisma.speciesBehavior.findMany({ where, select }),
    prisma.speciesHealthContent.findMany({ where, select }),
  ]);
  const sourced = sections.map((list) => new Set(list.filter((s) => Array.isArray(s.sources) && s.sources.length).map((s) => s.speciesId)));
  const wild = readWild();
  const natural = new Set(sections[1].filter((h) => 'habitatType' in h && h.habitatType === 'libre' && h.minSpaceSize).map((h) => h.speciesId));
  const photos = latinIn('species-photos.ts', /latin: '([^']+)'/g);
  const rows = profiles.map((p) => ({
    speciesId: p.speciesId,
    name: p.commonNameFr,
    scientificName: p.scientificName,
    category: p.category,
    wild: wild.has(p.scientificName.toLowerCase()),
    photo: photos.has(p.scientificName.toLowerCase()),
    present: SECTIONS.filter((s, i) => sourced[i].has(p.speciesId) && (s !== 'habitat' || !wild.has(p.scientificName.toLowerCase()) || natural.has(p.speciesId))),
  }));
  const reasons = JSON.parse(fs.readFileSync(path.join(__dirname, 'enrichment/vides.json'), 'utf-8')) as Record<string, string>;
  fs.writeFileSync(path.join(REPO, 'docs/COUVERTURE-FICHES.md'), renderCoverage(rows, reasons));
  console.log(`${rows.length} espèces, ${rows.filter((r) => !missingSections(r).length).length} fiches complètes`);
}

if (require.main === module) {
  const prisma = new PrismaClient();
  main(prisma)
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
