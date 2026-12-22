import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CareShareRateLimitGuard } from '../common/guards/rate-limit.guard';
import { CareShareGuestService } from './care-share-guest.service';
import {
  CareShareCheckDto,
  CareShareNoteDto,
  CareSharePhotoDto,
  CareShareViewDto,
} from './dto/care-share.dto';

/**
 * Page de la personne qui garde. Tout est en POST, lecture comprise : le jeton reste dans le corps,
 * hors des adresses que gardent journaux, caches et historiques.
 */
@ApiTags('public')
@Controller('public/care-shares')
@UseGuards(CareShareRateLimitGuard)
@ApiResponse({ status: 404, description: 'CARE_SHARE_UNKNOWN' })
@ApiResponse({ status: 410, description: 'CARE_SHARE_ENDED' })
export class CareShareGuestController {
  constructor(private readonly shares: CareShareGuestService) {}

  @Post('view')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Animaux confiés, soins, consignes et contacts' })
  view(@Body() dto: CareShareViewDto) {
    return this.shares.view(dto.token, dto.locale);
  }

  @Post('photo')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: "Photo d'un animal confié" })
  photo(@Body() dto: CareSharePhotoDto) {
    return this.shares.photo(dto.token, dto.animalId);
  }

  @Post('check')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: "Coche ou décoche un soin d'hier ou d'aujourd'hui" })
  @ApiResponse({ status: 403, description: 'CARE_SHARE_READ_ONLY' })
  @ApiResponse({
    status: 409,
    description: 'CARE_SHARE_NOT_STARTED ou CARE_SHARE_CARE_CHANGED',
  })
  check(@Body() dto: CareShareCheckDto) {
    return this.shares.check(dto.token, dto.itemId, dto.done);
  }

  @Post('notes')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Laisse un mot au propriétaire' })
  @ApiResponse({ status: 429, description: 'CARE_SHARE_NOTES' })
  note(@Body() dto: CareShareNoteDto) {
    return this.shares.leaveNote(dto.token, dto.note, dto.animalId ?? null);
  }
}
