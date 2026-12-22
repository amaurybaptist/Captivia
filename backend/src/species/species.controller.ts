import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  NotFoundException,
  InternalServerErrorException,
  BadRequestException,
  UseGuards,
} from '@nestjs/common';
import { CatalogRateLimitGuard } from '../common/guards/rate-limit.guard';
import {
  ApiTags,
  ApiOperation,
  ApiQuery,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { SpeciesService } from './species.service';
import {
  GetSpeciesDto,
  SearchSpeciesDto,
  SpeciesLocaleDto,
} from '../dto/species.dto';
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
  @ApiOperation({ summary: 'Search the species catalogue by name or group' })
  @ApiQuery({ name: 'q', required: false, description: 'Search query' })
  @ApiQuery({ name: 'class', required: false, description: 'GBIF class' })
  @ApiQuery({ name: 'source', required: false, enum: ['catalog', 'gbif'] })
  @ApiQuery({ name: 'limit', required: false, default: 20 })
  @ApiQuery({ name: 'offset', required: false, default: 0 })
  @ApiResponse({ status: 200, description: 'Species found' })
  @ApiResponse({ status: 400, description: 'Neither a query nor a class' })
  async search(@Query() searchDto: SearchSpeciesDto) {
    if (!searchDto.q?.trim() && !searchDto.class) {
      throw new BadRequestException('Query parameter is required');
    }
    return this.speciesService.searchSpecies(
      searchDto.q || '',
      searchDto.limit || 20,
      searchDto.offset || 0,
      { class: searchDto.class },
      searchDto.source ?? 'catalog',
    );
  }

  /** Plan du site : une seule réponse, sans données d'utilisateur. Avant `:id`. */
  @Get('ids')
  @Header('Cache-Control', 'public, max-age=3600')
  @ApiOperation({ summary: 'List the species sheets worth indexing' })
  @ApiResponse({ status: 200, description: 'Array of { id, updatedAt }' })
  async listIds() {
    return this.speciesService.listIndexable();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get species details by ID' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Species details' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getSpecies(
    @Param() getSpeciesDto: GetSpeciesDto,
    @Query() query: SpeciesLocaleDto,
  ) {
    const id = getSpeciesDto.id;
    if (!/^\d+$/.test(id)) {
      throw new NotFoundException('Species not found');
    }
    try {
      const response = await this.speciesService.getSpecies(id, query.locale);
      return response;
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch species details');
    }
  }

  @Get(':id/vernacular')
  @ApiOperation({ summary: 'Get vernacular names for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Vernacular names' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getVernacularNames(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      const response = await this.speciesService.getVernacularNames(
        getSpeciesDto.id,
      );
      return response.results || [];
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch vernacular names');
    }
  }

  @Get(':id/iucn')
  @ApiOperation({ summary: 'Get IUCN status for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'IUCN status' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getIucn(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      return await this.speciesService.getIucn(getSpeciesDto.id);
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException(
          'IUCN status not available for this species',
        );
      }
      throw toUpstreamHttpException(error, 'Failed to fetch IUCN status');
    }
  }

  @Get(':id/reproduction')
  @ApiOperation({ summary: 'Get reproduction factsheet for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Reproduction factsheet' })
  @ApiResponse({
    status: 404,
    description: 'Reproduction data not available for this species',
  })
  async getReproduction(
    @Param() getSpeciesDto: GetSpeciesDto,
    @Query() query: SpeciesLocaleDto,
  ) {
    try {
      return await this.speciesService.getReproduction(
        getSpeciesDto.id,
        query.locale,
      );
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

  @Get(':id/distributions')
  @ApiOperation({ summary: 'Get distribution data for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Distribution data' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getDistributions(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      const response = await this.speciesService.getDistributions(
        getSpeciesDto.id,
      );
      return response;
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch distribution data');
    }
  }

  @Get(':id/media')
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

  @Get(':id/metrics')
  @ApiOperation({ summary: 'Get metrics for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Metrics data' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getMetrics(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      return await this.speciesService.getMetrics(getSpeciesDto.id);
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch metrics');
    }
  }

  @Get(':id/occurrences/count')
  @ApiOperation({ summary: 'Get occurrence count by country' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Occurrence count' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async countOccurrences(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      return await this.speciesService.countOccurrences(getSpeciesDto.id);
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch occurrence count');
    }
  }
}
