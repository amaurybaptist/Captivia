import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  Prisma,
  SpeciesBehavior,
  SpeciesFeeding,
  SpeciesHabitat,
  SpeciesProfile,
  SpeciesReproduction,
} from '@prisma/client';
import { foldWords } from './fold-words';
import { currentSpeciesId } from './retired-species';
import {
  COMMON_SPECIES,
  speciesGroup,
  type SpeciesGroup,
} from './species-groups';
import { parseSearchQuery, type SearchTerm } from './species-search';
import {
  BREED_ID_MIN,
  findParentSpecies,
  InheritedFrom,
  isBreedId,
  toInheritedFrom,
} from './species-parent';

/**
 * Dernière race du premier lot du catalogue : les plus connues, saisies à la main, dans leur ordre
 * de notoriété. Les races importées en masse viennent ensuite, par ordre alphabétique.
 */
const LAST_WELL_KNOWN_BREED = 2_000_000_265;

/** Nom sourcé par langue (en, es, de, it, pt) ; absent : aucun nom fiable dans cette langue. */
export type SpeciesNames = Record<string, string>;

interface SpeciesFilterProfile {
  category?: string;
  domesticationType?: string;
}

interface Sections {
  feeding: SpeciesFeeding | null;
  habitat: SpeciesHabitat | null;
  behavior: SpeciesBehavior | null;
}
type SectionKey = keyof Sections;

function isComplete(sections: Sections): boolean {
  return !!(sections.feeding && sections.habitat && sections.behavior);
}

/** Sections reprises de l'espèce parente d'une race (null : aucune). */
export type SectionsInheritedFrom = InheritedFrom & { sections: SectionKey[] };

export interface SpeciesProfileDetail {
  profile: SpeciesProfile | null;
  feeding?: SpeciesFeeding | null;
  habitat?: SpeciesHabitat | null;
  behavior?: SpeciesBehavior | null;
  inheritedFrom?: SectionsInheritedFrom | null;
}

export type ReproductionDetail = SpeciesReproduction & {
  inheritedFrom: InheritedFrom | null;
};

/** Résultat de recherche construit à partir d'une fiche espèce locale. */
export interface ProfileSearchItem {
  key: number;
  name: string;
  canonicalName: string;
  scientificName: string;
  vernacularName: string;
  names: SpeciesNames;
  category: string;
  subcategory: string | null;
  /** Animal courant (chien, serpent, tortue…) : silhouette et vocabulaire du site. */
  group: SpeciesGroup | null;
  domesticationType: string;
  description: string | null;
  lastReviewedAt: Date | null;
}

export interface ProfileSearchResult {
  results: ProfileSearchItem[];
  total: number;
  source: 'profile';
}

@Injectable()
export class SpeciesProfileService {
  private readonly logger = new Logger(SpeciesProfileService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Recherche dans le catalogue local (`SpeciesProfile.searchText`, voir species-search.ts).
   * Tous les mots tapés sont exigés, chacun comme début d'un mot des noms de la fiche ou de son
   * espèce ; un mot de groupe (« serpent ») doit être entier. Ordre :
   *  0. nom ou alias égal à la requête, dans n'importe quelle langue ;
   *  1. animal courant dont un nom contient les mots tapés, ou courant dans le groupe demandé ;
   *  2. race de l'espèce demandée, ou animal du groupe demandé ;
   *  3. mots entiers d'un nom, 4. début du nom, 5. autre correspondance.
   * À rang égal : animaux courants, espèces, races les plus connues, puis ordre alphabétique et
   * identifiant (pagination stable). Sans texte, même ordre dans la catégorie demandée.
   */
  async searchFromProfile(
    query: string,
    limit: number = 20,
    offset: number = 0,
    filters?: SpeciesFilterProfile,
  ): Promise<ProfileSearchResult> {
    const parsed = parseSearchQuery(query ?? '');
    const text = Prisma.sql`p."searchText"`;
    const own = Prisma.sql`split_part(${text}, '|', 1)`;
    const parent = Prisma.sql`split_part(${text}, '|', 2)`;
    const conditions: Prisma.Sql[] = [Prisma.sql`p."searchText" <> ''`];
    let relevance = Prisma.sql`5`;
    if ((query ?? '').trim()) {
      // Requête sans lettre ni chiffre (« ??? ») : rien à chercher.
      if (parsed.terms.length === 0) {
        return { results: [], total: 0, source: 'profile' };
      }
      const forms = ({ word, stem }: SearchTerm) => [...new Set([word, stem])];
      const groupPatterns = (term: SearchTerm) =>
        forms(term).map((w) => `%~${w};%`);
      const everyWord = Prisma.join(
        parsed.terms.map(
          (term) =>
            Prisma.sql`(${text} LIKE ${`% ${term.stem}%`} OR ${text} LIKE ANY(${groupPatterns(term)}::text[]))`,
        ),
        ' AND ',
      );
      const joined = parsed.compact.filter((c) => c.length >= 5);
      conditions.push(
        joined.length > 0
          ? Prisma.sql`((${everyWord}) OR ${text} LIKE ANY(${joined.map((c) => `%=${c}%`)}::text[]))`
          : Prisma.sql`(${everyWord})`,
      );
      const exact = parsed.compact.map((c) => `%=${c};%`);
      const inGroup =
        parsed.terms.length === 1
          ? Prisma.sql`${text} LIKE ANY(${groupPatterns(parsed.terms[0])}::text[])`
          : Prisma.sql`false`;
      const wholeWords = Prisma.join(
        parsed.terms.map(
          (term) =>
            Prisma.sql`${own} LIKE ANY(${forms(term).map((w) => `% ${w} %`)}::text[])`,
        ),
        ' AND ',
      );
      relevance = Prisma.sql`CASE
        WHEN ${own} LIKE ANY(${exact}::text[]) THEN 0
        WHEN c."position" IS NOT NULL AND ((${wholeWords}) OR ${inGroup}) THEN 1
        WHEN ${parent} LIKE ANY(${exact}::text[]) OR ${inGroup} THEN 2
        WHEN ${wholeWords} THEN 3
        WHEN ${own} LIKE ${` ${parsed.terms[0].stem}%`} THEN 4
        ELSE 5
      END`;
    }
    if (filters?.category) {
      conditions.push(Prisma.sql`p."category" = ${filters.category}`);
    }
    if (filters?.domesticationType) {
      conditions.push(
        Prisma.sql`p."domesticationType" = ${filters.domesticationType}`,
      );
    }
    const where = Prisma.join(conditions, ' AND ');

    const [profiles, counted] = await Promise.all([
      this.prisma.$queryRaw<SpeciesProfile[]>`
        SELECT p.*
        FROM "SpeciesProfile" p
        LEFT JOIN unnest(${[...COMMON_SPECIES]}::int[]) WITH ORDINALITY AS c("sid", "position")
          ON c."sid" = p."speciesId"
        WHERE ${where}
        ORDER BY ${relevance} ASC,
          c."position" ASC NULLS LAST,
          (p."speciesId" >= ${BREED_ID_MIN}) ASC,
          CASE WHEN p."speciesId" BETWEEN ${BREED_ID_MIN} AND ${LAST_WELL_KNOWN_BREED} THEN p."speciesId" END ASC NULLS LAST,
          p."commonNameFr" ASC,
          p."speciesId" ASC
        LIMIT ${limit} OFFSET ${offset}
      `,
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT count(*) AS "total" FROM "SpeciesProfile" p WHERE ${where}
      `,
    ]);

    return {
      results: await this.toSearchItems(profiles),
      total: Number(counted[0]?.total ?? 0),
      source: 'profile',
    };
  }

  /**
   * Fiches au nom le plus proche d'une requête sans résultat (« yorkshir terier ») : propositions
   * présentées comme telles, jamais mêlées aux résultats.
   */
  async suggest(
    query: string,
    category?: string,
  ): Promise<ProfileSearchItem[]> {
    const words = foldWords(query).join(' ');
    if (words.length < 4) return [];
    const inCategory = category
      ? Prisma.sql`AND p."category" = ${category}`
      : Prisma.empty;
    const profiles = await this.prisma.$queryRaw<SpeciesProfile[]>`
      SELECT p.* FROM "SpeciesProfile" p,
        LATERAL (SELECT word_similarity(${words}, split_part(p."searchText", '|', 1)) AS "score") s
      WHERE s."score" >= 0.5 ${inCategory}
      ORDER BY s."score" DESC, p."speciesId" ASC
      LIMIT 3
    `;
    return this.toSearchItems(profiles);
  }

  /** Fiches qui ont un contenu propre (description ou section) : à indexer par les moteurs. */
  async listIndexable(): Promise<{ id: number; updatedAt: Date }[]> {
    const rows = await this.prisma.speciesProfile.findMany({
      where: {
        OR: [
          { NOT: { OR: [{ description: null }, { description: '' }] } },
          { feedings: { some: {} } },
          { habitats: { some: {} } },
          { behaviors: { some: {} } },
          { healthContents: { some: {} } },
        ],
      },
      select: { speciesId: true, updatedAt: true },
      orderBy: { speciesId: 'asc' },
    });
    // Une fiche en double renvoie vers la fiche gardée : seule celle-ci est annoncée.
    return rows
      .filter((r) => currentSpeciesId(r.speciesId) === r.speciesId)
      .map((r) => ({ id: r.speciesId, updatedAt: r.updatedAt }));
  }

  /** Noms sourcés dans les autres langues (`{ en: 'Dog', de: 'Haushund' }`), par fiche. */
  async namesFor(speciesIds: number[]): Promise<Map<number, SpeciesNames>> {
    const byId = new Map<number, SpeciesNames>();
    if (speciesIds.length === 0) return byId;
    const rows = await this.prisma.speciesName.findMany({
      where: { speciesId: { in: speciesIds } },
      select: { speciesId: true, locale: true, name: true },
    });
    for (const row of rows) {
      const names = byId.get(row.speciesId) ?? {};
      names[row.locale] = row.name;
      byId.set(row.speciesId, names);
    }
    return byId;
  }

  private async toSearchItems(
    profiles: SpeciesProfile[],
  ): Promise<ProfileSearchItem[]> {
    const names = await this.namesFor(profiles.map((p) => p.speciesId));
    return profiles.map((profile) => ({
      key: profile.speciesId,
      name: profile.commonNameFr || profile.scientificName,
      canonicalName: profile.commonNameFr || profile.scientificName,
      scientificName: profile.scientificName,
      vernacularName: profile.commonNameFr,
      names: names.get(profile.speciesId) ?? {},
      category: profile.category,
      subcategory: profile.subcategory,
      group: speciesGroup(profile.scientificName, profile.subcategory),
      domesticationType: profile.domesticationType,
      description: profile.description,
      lastReviewedAt: profile.lastReviewedAt ?? null,
    }));
  }

  /**
   * Fiche locale et sections éditoriales (alimentation, habitat, comportement), chacune dans la
   * langue demandée si elle existe, sinon en français : `locale` de la section dit laquelle, pour
   * que l'interface l'annonce. Pour une race,
   * une section absente est héritée de l'espèce parente (`inheritedFrom`) : jamais de section
   * générée par modèle, toujours la donnée sourcée de l'espèce.
   */
  async getBySpeciesId(
    speciesId: number,
    locale: string = 'fr',
  ): Promise<SpeciesProfileDetail> {
    this.logger.log(
      `Getting species detail: speciesId=${speciesId}, locale=${locale}`,
    );

    const [profile, own] = await Promise.all([
      this.prisma.speciesProfile.findUnique({
        where: { speciesId },
      }),
      this.loadSections(speciesId, locale),
    ]);

    if (!profile || !isBreedId(speciesId) || isComplete(own)) {
      return { profile, ...own, inheritedFrom: null };
    }

    const parent = await findParentSpecies(
      this.prisma,
      speciesId,
      profile.scientificName,
    );
    if (!parent) {
      return { profile, ...own, inheritedFrom: null };
    }
    const fromParent = await this.loadSections(parent.speciesId, locale);
    const sections: Sections = {
      feeding: own.feeding ?? fromParent.feeding,
      habitat: own.habitat ?? fromParent.habitat,
      behavior: own.behavior ?? fromParent.behavior,
    };
    const inherited = (Object.keys(sections) as SectionKey[]).filter(
      (k) => !own[k] && sections[k],
    );
    return {
      profile,
      ...sections,
      inheritedFrom:
        inherited.length > 0
          ? { ...toInheritedFrom(parent), sections: inherited }
          : null,
    };
  }

  /** Nom scientifique d'une fiche locale (null : pas de fiche). */
  async getScientificName(speciesId: number): Promise<string | null> {
    const profile = await this.prisma.speciesProfile.findUnique({
      where: { speciesId },
      select: { scientificName: true },
    });
    return profile ? profile.scientificName : null;
  }

  private async loadSections(
    speciesId: number,
    locale: string,
  ): Promise<Sections> {
    const where = { speciesId, locale: { in: [...new Set([locale, 'fr'])] } };
    const [feedings, habitats, behaviors] = await Promise.all([
      this.prisma.speciesFeeding.findMany({ where }),
      this.prisma.speciesHabitat.findMany({ where }),
      this.prisma.speciesBehavior.findMany({ where }),
    ]);
    const best = <T extends { locale: string }>(rows: T[]): T | null =>
      rows.find((r) => r.locale === locale) ?? rows[0] ?? null;
    return {
      feeding: best(feedings),
      habitat: best(habitats),
      behavior: best(behaviors),
    };
  }

  /**
   * Fiche reproduction, dans la langue demandée sinon en français. Une race sans fiche reprend
   * celle de son espèce, signalée par `inheritedFrom`.
   */
  async getReproduction(
    speciesId: number,
    locale: string = 'fr',
  ): Promise<ReproductionDetail | null> {
    const own = await this.findReproduction(speciesId, locale);
    if (own) return { ...own, inheritedFrom: null };
    if (!isBreedId(speciesId)) return null;
    const parent = await findParentSpecies(this.prisma, speciesId);
    if (!parent) return null;
    const inherited = await this.findReproduction(parent.speciesId, locale);
    return inherited
      ? { ...inherited, inheritedFrom: toInheritedFrom(parent) }
      : null;
  }

  private async findReproduction(
    speciesId: number,
    locale: string,
  ): Promise<SpeciesReproduction | null> {
    const rows = await this.prisma.speciesReproduction.findMany({
      where: { speciesId },
      orderBy: { locale: 'asc' },
    });
    return (
      rows.find((r) => r.locale === locale) ??
      rows.find((r) => r.locale === 'fr') ??
      rows[0] ??
      null
    );
  }
}
