import {
  Body,
  Controller,
  HttpCode,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ImportCarnetDto } from './carnet-import.dto';
import { CarnetImportService } from './carnet-import.service';

type AuthRequest = { user: { id: string } };

@ApiTags('animals')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
// Chaque appel vérifie jusqu'à plusieurs milliers d'entrées.
@Throttle({ default: { limit: 20, ttl: 60_000 } })
@Controller('users/me/animals/import')
export class CarnetImportController {
  constructor(private readonly service: CarnetImportService) {}

  @Post('preview')
  @HttpCode(200)
  @ApiOperation({ summary: 'What importing a Captivia record would add' })
  preview(@Body() dto: ImportCarnetDto) {
    return this.service.preview(dto.carnet);
  }

  @Post()
  @ApiOperation({ summary: 'Create an animal from an exported record' })
  import(@Request() req: AuthRequest, @Body() dto: ImportCarnetDto) {
    return this.service.import(req.user.id, dto.carnet);
  }
}
