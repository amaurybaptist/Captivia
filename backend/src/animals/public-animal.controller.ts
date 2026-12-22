import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { PublicAnimalService } from './public-animal.service';
import { SightingDto } from './dto/lost-notice.dto';
import {
  RateLimitGuard,
  SightingRateLimitGuard,
} from '../common/guards/rate-limit.guard';

@ApiTags('public')
@Controller('public/animal')
@ApiParam({ name: 'slug', description: 'Public slug of the animal' })
export class PublicAnimalController {
  constructor(private readonly publicAnimals: PublicAnimalService) {}

  @Get(':slug')
  @UseGuards(RateLimitGuard)
  @ApiOperation({
    summary:
      'Get the public profile of an animal by slug (QR scan). No auth. Opt-in by the owner; whitelist of fields only. Carries `lost` while a lost notice is active.',
  })
  @ApiQuery({
    name: 'photo',
    required: false,
    description:
      '0: leave an embedded photo out (`photoLater`), for slow networks',
  })
  async getBySlug(
    @Param('slug') slug: string,
    @Res({ passthrough: true }) res: Response,
    @Query('photo') photo?: string,
  ) {
    // Posés avant tout (y compris pour les 404) : pas d'indexation, pas de cache
    // (la révocation du lien doit être immédiate).
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    return this.publicAnimals.getProfile(slug, { withPhoto: photo !== '0' });
  }

  @Post(':slug/sightings')
  @HttpCode(202)
  @UseGuards(SightingRateLimitGuard)
  @ApiOperation({
    summary:
      'Relay a short message to the owner of a lost animal by e-mail. No auth, nothing stored, owner address never disclosed.',
  })
  @ApiResponse({ status: 202, description: 'Message handed over' })
  @ApiResponse({ status: 404, description: 'No active lost notice' })
  @ApiResponse({ status: 429, description: 'Too many messages' })
  @ApiResponse({ status: 503, description: 'SIGHTING_NOT_SENT' })
  async reportSighting(@Param('slug') slug: string, @Body() dto: SightingDto) {
    await this.publicAnimals.relaySighting(slug, dto);
    return { status: 'sent' };
  }
}
