import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, SpeciesLegislation } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationQueryDto, toPage } from '../common/dto/pagination-query.dto';
import { SpeciesPlusService } from './services/speciesplus.service';
import { describeHttpError } from '../external/http-safety';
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

/** Ligne telle que l'API la publie : sans relecture humaine sourcée, ni statut ni détail. */
export function toPublicLegislation(row: SpeciesLegislation) {
  const details = (row.details ?? {}) as { needsReview?: unknown };
  const reviewed =
    details.needsReview === false && row.sources.some(isOfficialPage);
  return {
    country: row.country,
    needsReview: !reviewed,
    status: reviewed ? row.status : null,
    details: reviewed ? row.details : null,
    sources: row.sources,
  };
}

@Injectable()
export class LegislationService {
  private readonly logger = new Logger(LegislationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly speciesPlusService: SpeciesPlusService,
  ) {}

  /**
   * Réglementation d'une espèce, par pays. Un statut n'est donné que s'il a été relu par une
   * personne ET s'il cite une page officielle précise ; sinon la ligne revient sans statut ni
   * détail, `needsReview: true`. Une race reprend les lignes de son espèce (`inheritedFrom`).
   */
  async getSpeciesLegislation(
    requestedId: number,
    country?: string,
    page?: PaginationQueryDto,
  ) {
    const speciesId = currentSpeciesId(requestedId);
    const where = country ? { country: country.toUpperCase() } : {};
    const find = (id: number) =>
      this.prisma.speciesLegislation.findMany({
        where: { speciesId: id, ...where },
        orderBy: [{ country: 'asc' }, { id: 'asc' }],
        ...(country ? {} : toPage(page)),
      });
    let rows = await find(speciesId);
    let inheritedFrom: InheritedFrom | null = null;
    if (rows.length === 0 && isBreedId(speciesId)) {
      const parent = await findParentSpecies(this.prisma, speciesId);
      if (parent) {
        rows = await find(parent.speciesId);
        if (rows.length > 0) inheritedFrom = toInheritedFrom(parent);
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
      country: country?.toUpperCase(),
      editorial: rows.map(toPublicLegislation),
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
