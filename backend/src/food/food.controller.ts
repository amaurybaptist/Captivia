import { Throttle } from '@nestjs/throttler';
import { SPECIES_PAGE_THROTTLE } from '../config/throttle.config';
import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { OpenPetFoodFactsService } from './services/openpetfoodfacts.service';
import { PublicCache } from '../common/http/public-cache.interceptor';
import { FoodSpeciesParamDto } from './dto/food-search.dto';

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
      'Dog and cat foods listed in Open Pet Food Facts; empty for every other species',
  })
  @ApiParam({
    name: 'species',
    description: 'Scientific name (Canis lupus familiaris, Felis catus)',
  })
  @ApiResponse({ status: 200, description: 'Food products for species' })
  async getFoodBySpecies(@Param() params: FoodSpeciesParamDto) {
    return this.openPetFoodFactsService.searchBySpecies(params.species);
  }
}
