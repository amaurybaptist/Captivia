import { Throttle } from '@nestjs/throttler';
import { SPECIES_PAGE_THROTTLE } from '../config/throttle.config';
import { Controller, Get, Query, Param } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { OpenPetFoodFactsService } from './services/openpetfoodfacts.service';
import { PublicCache } from '../common/http/public-cache.interceptor';
import {
  FoodSpeciesParamDto,
  FoodSpeciesQueryDto,
} from './dto/food-search.dto';

@ApiTags('food')
@Controller('food')
export class FoodController {
  constructor(
    private readonly openPetFoodFactsService: OpenPetFoodFactsService,
  ) {}

  @Get('species/:species')
  @PublicCache()
  // Onglet Alimentation de chaque fiche : limite d'une route de lecture (réponses en cache).
  @Throttle(SPECIES_PAGE_THROTTLE)
  @ApiOperation({
    summary: 'Get food products for a species',
    description:
      'Get recommended food products for a specific animal species (uses mapping by species name + Open Pet Food Facts)',
  })
  @ApiParam({
    name: 'species',
    description: 'Animal species (e.g., dog, cat, Boa constrictor)',
  })
  @ApiQuery({
    name: 'type',
    required: false,
    description: 'Food type (dry, wet, treats)',
  })
  @ApiResponse({ status: 200, description: 'Food products for species' })
  async getFoodBySpecies(
    @Param() params: FoodSpeciesParamDto,
    @Query() query: FoodSpeciesQueryDto,
  ) {
    try {
      return await this.openPetFoodFactsService.searchBySpecies(
        params.species,
        query.type,
      );
    } catch {
      // Jamais de 500 : au pire, une liste vide signalée comme dégradée.
      return { products: [], count: 0, page: 1, degraded: true };
    }
  }
}
