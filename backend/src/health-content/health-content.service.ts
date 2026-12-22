import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, SpeciesHealthContent } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PubmedService } from './services/pubmed.service';
import { describeHttpError } from '../external/http-safety';
import { currentSpeciesId } from '../species/retired-species';
import {
  findParentSpecies,
  InheritedFrom,
  isBreedId,
  toInheritedFrom,
} from '../species/species-parent';

@Injectable()
export class HealthContentService {
  private readonly logger = new Logger(HealthContentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pubmedService: PubmedService,
  ) {}

  /**
   * Fiche santé d'une espèce, dans la langue demandée si elle existe, sinon en français :
   * `editorial.contentLocale` dit laquelle, pour que l'interface l'annonce. Une race sans fiche
   * reprend celle de son espèce (`inheritedFrom`), jamais un modèle générique.
   */
  async getSpeciesHealth(requestedId: number, disease?: string, locale = 'fr') {
    const speciesId = currentSpeciesId(requestedId);
    let content = await this.findContent(speciesId, locale);
    let inheritedFrom: InheritedFrom | null = null;
    if (!content && isBreedId(speciesId)) {
      const parent = await findParentSpecies(this.prisma, speciesId);
      if (parent) {
        content = await this.findContent(parent.speciesId, locale);
        if (content) inheritedFrom = toInheritedFrom(parent);
      }
    }

    // Références PubMed : recherche par nom scientifique (profil local de l'espèce).
    // Pas de profil → aucun appel PubMed. Panne PubMed → fiche servie sans références,
    // signalée par `pubmedAvailable: false` (jamais une erreur 5xx ni un résultat caché).
    let pubmedArticles: unknown[] = [];
    let pubmedAvailable = true;
    const profile = await this.prisma.speciesProfile.findUnique({
      where: { speciesId },
      select: { scientificName: true },
    });
    if (profile?.scientificName) {
      try {
        pubmedArticles = await this.pubmedService.searchBySpeciesAndDisease(
          profile.scientificName,
          disease,
        );
      } catch (error) {
        pubmedAvailable = false;
        this.logger.warn(
          `PubMed indisponible pour l'espèce ${speciesId}: ${describeHttpError(error)}`,
        );
      }
    }

    return {
      speciesId,
      locale,
      editorial: content
        ? {
            diseases: content.diseases,
            sources: content.sources,
            contentLocale: content.locale,
          }
        : null,
      inheritedFrom,
      pubmed: pubmedArticles,
      pubmedAvailable,
      disclaimer:
        'Cette information ne remplace pas un avis vétérinaire. Consultez toujours un professionnel en cas de doute.',
    };
  }

  private async findContent(
    speciesId: number,
    locale: string,
  ): Promise<SpeciesHealthContent | null> {
    const rows = await this.prisma.speciesHealthContent.findMany({
      where: { speciesId, locale: { in: [...new Set([locale, 'fr'])] } },
    });
    return rows.find((r) => r.locale === locale) ?? rows[0] ?? null;
  }

  async createOrUpdateHealthContent(
    speciesId: number,
    locale: string,
    diseases: Prisma.InputJsonValue,
    sources: Prisma.InputJsonValue,
  ) {
    try {
      return await this.prisma.speciesHealthContent.upsert({
        where: {
          speciesId_locale: {
            speciesId,
            locale,
          },
        },
        create: {
          speciesId,
          locale,
          diseases,
          sources,
        },
        update: {
          diseases,
          sources,
        },
      });
    } catch (e) {
      // W1-09 : FK SpeciesHealthContent.speciesId -> SpeciesProfile (P2003) = fiche espèce inexistante.
      if ((e as { code?: string })?.code === 'P2003') {
        throw new NotFoundException('Species not found');
      }
      throw e;
    }
  }

  async searchPubMed(query: string, maxResults = 10): Promise<unknown[]> {
    return this.pubmedService.searchArticles(query, maxResults);
  }
}
