import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, SpeciesLegislation } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationQueryDto, toPage } from '../common/dto/pagination-query.dto';
import { SpeciesPlusService } from './services/speciesplus.service';
import { describeHttpError } from '../external/http-safety';
import { isSourcedEntry, LegislationDetails } from './legislation-entry';
import { euInvasiveNotice } from '../species/eu-invasive-species';
import { currentSpeciesId } from '../species/retired-species';
import {
  findParentSpecies,
  InheritedFrom,
  isBreedId,
  toInheritedFrom,
} from '../species/species-parent';

/** Page officielle précise : ni nom de domaine seul, ni encyclopédie. */
function isOfficialPage(source: string): boolean {
  return (
    /^https:\/\/[^/\s]+\/\S+/.test(source) &&
    !/^https:\/\/[^/]*\bwikipedia\.org\//.test(source)
  );
}

/**
 * Ligne telle que l'API la publie. `status`, un verdict, attend une relecture humaine sourcée. Le
 * détail se publie avant cette relecture s'il cite les textes officiels (`isSourcedEntry`), toujours
 * avec `needsReview: true` ; sans citation, il est tu.
 */
export function toPublicLegislation(row: SpeciesLegislation) {
  const details = (row.details ?? {}) as { needsReview?: unknown };
  const reviewed =
    details.needsReview === false && row.sources.some(isOfficialPage);
  return {
    country: row.country,
    needsReview: !reviewed,
    status: reviewed ? row.status : null,
    details: reviewed || isSourcedEntry(row.details) ? row.details : null,
    sources: row.sources,
  };
}

type PublicLegislation = ReturnType<typeof toPublicLegislation>;

const breedRuleOf = (row: PublicLegislation) =>
  (row.details as Partial<LegislationDetails> | null)?.breedRule ?? null;

/** Lignes d'une race : celles de son espèce, complétées par la règle qui nomme la race. */
function mergeBreedRules(
  own: PublicLegislation[],
  parent: PublicLegislation[],
): PublicLegislation[] {
  const rules = new Map(own.map((row) => [row.country, row]));
  const merged = parent.map((row) => {
    const mine = rules.get(row.country);
    rules.delete(row.country);
    if (!mine || !row.details) return mine ?? row;
    return {
      ...row,
      details: { ...(row.details as object), breedRule: breedRuleOf(mine) },
      sources: [...new Set([...mine.sources, ...row.sources])],
    } as PublicLegislation;
  });
  return [...merged, ...rules.values()].sort((a, b) =>
    a.country.localeCompare(b.country),
  );
}

@Injectable()
export class LegislationService {
  private readonly logger = new Logger(LegislationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly speciesPlusService: SpeciesPlusService,
  ) {}

  /**
   * Réglementation d'une espèce, par pays (`country=BE` renvoie aussi les Régions, `BE-WAL`…). Un
   * statut n'est donné que s'il a été relu par une personne ET s'il cite une page officielle
   * précise. Une race reprend les lignes de son espèce (`inheritedFrom`), avec les règles qui la
   * nomment (`details.breedRule`).
   */
  async getSpeciesLegislation(
    requestedId: number,
    country?: string,
    page?: PaginationQueryDto,
  ) {
    const speciesId = currentSpeciesId(requestedId);
    const code = country?.toUpperCase();
    const where = code
      ? { OR: [{ country: code }, { country: { startsWith: `${code}-` } }] }
      : {};
    const find = (id: number) =>
      this.prisma.speciesLegislation.findMany({
        where: { speciesId: id, ...where },
        orderBy: [{ country: 'asc' }, { id: 'asc' }],
        ...(country ? {} : toPage(page)),
      });
    let editorial = (await find(speciesId)).map(toPublicLegislation);
    let inheritedFrom: InheritedFrom | null = null;
    if (isBreedId(speciesId) && editorial.every(breedRuleOf)) {
      const parent = await findParentSpecies(this.prisma, speciesId);
      if (parent) {
        const rows = (await find(parent.speciesId)).map(toPublicLegislation);
        if (rows.length > 0) inheritedFrom = toInheritedFrom(parent);
        editorial = mergeBreedRules(editorial, rows);
      }
    }
    const profile = await this.prisma.speciesProfile.findUnique({
      where: { speciesId },
      select: { scientificName: true },
    });

    // Species+ (CITES / UE) : uniquement si l'intégration est configurée (jeton), via le nom
    // scientifique du profil local. Jamais de donnée inventée : `status` dit ce qu'il en est.
    const speciesPlus = await this.getSpeciesPlusInfo(
      speciesId,
      profile?.scientificName,
    );

    return {
      speciesId,
      country: code,
      editorial,
      inheritedFrom,
      euInvasive: euInvasiveNotice(profile?.scientificName),
      speciesPlus,
      disclaimer:
        'Informations indicatives. Vérifiez toujours la réglementation locale en vigueur.',
    };
  }

  /**
   * Statut Species+ d'une espèce :
   * - `disabled`    : pas de jeton SPECIESPLUS_API_TOKEN (intégration désactivée) ;
   * - `not_found`   : pas de profil local, ou taxon absent de Species+ ;
   * - `unavailable` : Species+ en panne (disjoncteur / réseau) — la fiche reste servie ;
   * - `ok`          : listes CITES et UE issues de Species+.
   */
  private async getSpeciesPlusInfo(
    speciesId: number,
    scientificName: string | null | undefined,
  ): Promise<{
    status: 'disabled' | 'not_found' | 'unavailable' | 'ok';
    taxonId?: number;
    cites: unknown[] | null;
    eu: unknown[] | null;
  }> {
    if (!this.speciesPlusService.isConfigured()) {
      return { status: 'disabled', cites: null, eu: null };
    }
    if (!scientificName) {
      return { status: 'not_found', cites: null, eu: null };
    }
    try {
      const taxa =
        await this.speciesPlusService.searchByScientificName(scientificName);
      const wanted = scientificName.trim().toLowerCase();
      const taxon =
        taxa.find((t) => String(t?.full_name ?? '').toLowerCase() === wanted) ??
        taxa[0];
      if (!taxon || typeof taxon.id !== 'number') {
        return { status: 'not_found', cites: null, eu: null };
      }
      const [cites, eu] = await Promise.all([
        this.speciesPlusService.getCitesLegislation(taxon.id),
        this.speciesPlusService.getEULegislation(taxon.id),
      ]);
      return { status: 'ok', taxonId: taxon.id, cites, eu };
    } catch (error) {
      this.logger.warn(
        `Species+ indisponible pour l'espèce ${speciesId}: ${describeHttpError(error)}`,
      );
      return { status: 'unavailable', cites: null, eu: null };
    }
  }

  async createOrUpdateLegislation(
    speciesId: number,
    country: string,
    status: string,
    details: Prisma.InputJsonValue,
    sources: string[],
  ) {
    try {
      return await this.prisma.speciesLegislation.upsert({
        where: {
          speciesId_country: {
            speciesId,
            country: country.toUpperCase(),
          },
        },
        create: {
          speciesId,
          country: country.toUpperCase(),
          status,
          details,
          sources,
        },
        update: {
          status,
          details,
          sources,
        },
      });
    } catch (e) {
      // W1-09 : FK SpeciesLegislation.speciesId -> SpeciesProfile (P2003) = fiche espèce inexistante.
      if ((e as { code?: string })?.code === 'P2003') {
        throw new NotFoundException('Species not found');
      }
      throw e;
    }
  }

  async searchSpeciesPlus(scientificName: string) {
    return this.speciesPlusService.searchByScientificName(scientificName);
  }

  async getCitesLegislation(taxonId: number) {
    return this.speciesPlusService.getCitesLegislation(taxonId);
  }

  async getEULegislation(taxonId: number) {
    return this.speciesPlusService.getEULegislation(taxonId);
  }
}
