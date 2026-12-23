import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { LegislationService } from './legislation.service';
import {
  CreateLegislationDto,
  LegislationQueryDto,
} from './dto/legislation.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OperatorGuard } from '../common/guards/operator.guard';
import { PublicCache } from '../common/http/public-cache.interceptor';

@ApiTags('legislation')
@Controller('species/:speciesId/legislation')
export class LegislationController {
  constructor(private readonly legislationService: LegislationService) {}

  @Get()
  @PublicCache()
  @ApiOperation({
    summary: 'Get legislation information for a species',
    description:
      'Returns legislation status including CITES, EU Wildlife Trade Regulation, and country-specific rules',
  })
  @ApiParam({
    name: 'speciesId',
    description: 'GBIF species key',
    type: Number,
  })
  @ApiQuery({
    name: 'country',
    required: false,
    description: 'ISO country code (FR, US, GB, etc.)',
  })
  @ApiResponse({
    status: 200,
    description: 'Legislation information retrieved',
  })
  async getSpeciesLegislation(
    @Param('speciesId', ParseIntPipe) speciesId: number,
    @Query() query: LegislationQueryDto,
  ) {
    return this.legislationService.getSpeciesLegislation(
      speciesId,
      query.country,
      query,
    );
  }

  @Post()
  @UseGuards(JwtAuthGuard, OperatorGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create or update legislation content (admin only)',
    description: 'Add or update editorial legislation content for a species',
  })
  @ApiParam({
    name: 'speciesId',
    description: 'GBIF species key',
    type: Number,
  })
  @ApiResponse({
    status: 201,
    description: 'Legislation content created/updated',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async createOrUpdateLegislation(
    @Param('speciesId', ParseIntPipe) speciesId: number,
    @Body() body: CreateLegislationDto,
  ) {
    return this.legislationService.createOrUpdateLegislation(
      speciesId,
      body.country,
      body.status,
      body.details ?? {},
      body.sources ?? [],
    );
  }
}
