import { Prisma, type PrismaClient } from '@prisma/client';
import { buildSearchText, type SearchableSpecies } from './species-search';
import { isBreedId, scientificNameVariants } from './species-parent';

/**
 * Recalcule `SpeciesProfile.searchText` à partir des noms, des alias et de l'espèce parente.
 * Appelé en fin de seed et d'import de noms ; seules les lignes changées sont écrites.
 * Renvoie le nombre de fiches mises à jour.
 */
export async function refreshSearchText(
  db: Pick<PrismaClient, 'speciesProfile' | '$executeRaw'>,
): Promise<number> {
  const rows = await db.speciesProfile.findMany({
    select: {
      speciesId: true,
      commonNameFr: true,
      scientificName: true,
      category: true,
      subcategory: true,
      searchText: true,
      names: { select: { name: true }, orderBy: { locale: 'asc' } },
    },
    orderBy: { speciesId: 'asc' },
  });
  const species: (SearchableSpecies & { searchText: string })[] = rows.map(
    (row) => ({ ...row, names: row.names.map((n) => n.name) }),
  );
  const byLatin = new Map<string, SearchableSpecies>();
  for (const s of species) {
    if (isBreedId(s.speciesId)) continue;
    for (const latin of scientificNameVariants(s.scientificName)) {
      if (!byLatin.has(latin)) byLatin.set(latin, s);
    }
  }
  const changed: { id: number; text: string }[] = [];
  for (const s of species) {
    const parent = isBreedId(s.speciesId)
      ? scientificNameVariants(s.scientificName)
          .map((latin) => byLatin.get(latin))
          .find((p) => p !== undefined)
      : undefined;
    const text = buildSearchText(s, parent);
    if (text !== s.searchText) changed.push({ id: s.speciesId, text });
  }
  for (let i = 0; i < changed.length; i += 500) {
    const part = changed.slice(i, i + 500);
    await db.$executeRaw(Prisma.sql`
      UPDATE "SpeciesProfile" AS p SET "searchText" = v."text"
      FROM unnest(${part.map((c) => c.id)}::int[], ${part.map((c) => c.text)}::text[]) AS v("id", "text")
      WHERE p."speciesId" = v."id"`);
  }
  return changed.length;
}
