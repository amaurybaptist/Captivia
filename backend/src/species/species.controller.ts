import {
  Controller,
  Get,
  Param,
  Query,
  NotFoundException,
  InternalServerErrorException,
  BadRequestException,
  UseGuards,
} from '@nestjs/common';
import { PublicCache } from '../common/http/public-cache.interceptor';
import { CatalogRateLimitGuard } from '../common/guards/rate-limit.guard';
import {
  ApiTags,
  ApiOperation,
  ApiQuery,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { SpeciesService } from './species.service';
import { SearchSpeciesDto, GetSpeciesDto } from '../dto/species.dto';
import {
  isUpstreamNotFound,
  toUpstreamHttpException,
} from '../external/http/external-errors';

@UseGuards(CatalogRateLimitGuard)
@ApiTags('species')
@Controller('species')
export class SpeciesController {
  constructor(private readonly speciesService: SpeciesService) {}

  @Get('search')
  @ApiOperation({ summary: 'Search for species by name with optional filters' })
  @ApiQuery({ name: 'q', required: true, description: 'Search query' })
  @ApiQuery({ name: 'limit', required: false, default: 20 })
  @ApiQuery({ name: 'offset', required: false, default: 0 })
  @ApiQuery({ name: 'kingdom', required: false })
  @ApiQuery({ name: 'phylum', required: false })
  @ApiQuery({ name: 'class', required: false })
  @ApiQuery({ name: 'order', required: false })
  @ApiQuery({ name: 'family', required: false })
  @ApiQuery({ name: 'genus', required: false })
  @ApiQuery({ name: 'rank', required: false })
  @ApiQuery({ name: 'iucnStatus', required: false })
  @ApiQuery({ name: 'country', required: false })
  @ApiResponse({ status: 200, description: 'Species found' })
  @ApiResponse({ status: 404, description: 'Invalid query' })
  async search(@Query() searchDto: SearchSpeciesDto) {
    // La recherche peut se faire par texte OU par filtre(s) seul(s) (ex. catégorie
    // depuis la page d'accueil). 400 uniquement si aucun critère n'est fourni.
    const hasQuery = !!searchDto.q?.trim();
    const hasFilters = !!(
      searchDto.kingdom ||
      searchDto.phylum ||
      searchDto.class ||
      searchDto.order ||
      searchDto.family ||
      searchDto.genus ||
      searchDto.rank ||
      searchDto.iucnStatus ||
      searchDto.country
    );
    if (!hasQuery && !hasFilters) {
      throw new BadRequestException('Query parameter is required');
    }

    const filters = {
      kingdom: searchDto.kingdom,
      phylum: searchDto.phylum,
      class: searchDto.class,
      order: searchDto.order,
      family: searchDto.family,
      genus: searchDto.genus,
      rank: searchDto.rank,
      iucnStatus: searchDto.iucnStatus,
      country: searchDto.country,
      limit: searchDto.limit,
      offset: searchDto.offset,
    };

    const results = await this.speciesService.searchSpecies(
      searchDto.q || '',
      searchDto.limit || 20,
      searchDto.offset || 0,
      Object.fromEntries(
        Object.entries(filters).filter(
          ([, v]) => v !== undefined && v !== null && v !== '',
        ),
      ),
    );
    return results;
  }

  @Get(':id')
  @PublicCache()
  @ApiOperation({ summary: 'Get species details by ID' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Species details' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getSpecies(@Param() getSpeciesDto: GetSpeciesDto) {
    const id = getSpeciesDto.id;
    if (!/^\d+$/.test(id)) {
      throw new NotFoundException('Species not found');
    }
    try {
      const response = await this.speciesService.getSpecies(id);
      return response;
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch species details');
    }
  }

  @Get(':id/reproduction')
  @PublicCache()
  @ApiOperation({ summary: 'Get reproduction factsheet for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Reproduction factsheet' })
  @ApiResponse({
    status: 404,
    description: 'Reproduction data not available for this species',
  })
  async getReproduction(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      return await this.speciesService.getReproduction(getSpeciesDto.id);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new NotFoundException(
          'Reproduction data not available for this species',
        );
      }
      throw new InternalServerErrorException(
        'Failed to fetch reproduction data',
      );
    }
  }

  @Get(':id/media')
  @PublicCache()
  @ApiOperation({ summary: 'Get media for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Media data' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getMedia(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      const response = await this.speciesService.getMedia(getSpeciesDto.id);
      return response.results || [];
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch media data');
    }
  }
}
