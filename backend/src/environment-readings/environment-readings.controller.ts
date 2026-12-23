import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { EnvironmentReadingsService } from './environment-readings.service';
import {
  CreateEnvironmentReadingDto,
  ListEnvironmentReadingsQueryDto,
  UpdateEnvironmentReadingDto,
} from './dto/environment-reading.dto';

type AuthRequest = { user: { id: string } };

@ApiTags('animals')
// D-16 : ouvert à tous, comme le reste du carnet (la limite porte sur le nombre d'animaux).
@Controller('users/me/animals/:animalId/readings')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@ApiParam({ name: 'animalId', description: 'Animal ID' })
export class EnvironmentReadingsController {
  constructor(private readonly readings: EnvironmentReadingsService) {}

  @Get()
  @ApiOperation({
    summary: 'List habitat readings, latest first (cursor pagination)',
  })
  findAll(
    @Req() req: AuthRequest,
    @Param('animalId') animalId: string,
    @Query() query: ListEnvironmentReadingsQueryDto,
  ) {
    return this.readings.findAll(animalId, req.user.id, query);
  }

  @Get(':readingId')
  @ApiOperation({ summary: 'Get one habitat reading' })
  findOne(
    @Req() req: AuthRequest,
    @Param('animalId') animalId: string,
    @Param('readingId') readingId: string,
  ) {
    return this.readings.findOne(animalId, readingId, req.user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Add a habitat reading (at least one value)' })
  @ApiResponse({ status: 409, description: 'Archived animal: read-only' })
  create(
    @Req() req: AuthRequest,
    @Param('animalId') animalId: string,
    @Body() dto: CreateEnvironmentReadingDto,
  ) {
    return this.readings.create(animalId, req.user.id, dto);
  }

  @Patch(':readingId')
  @ApiOperation({ summary: 'Update a habitat reading (null clears a value)' })
  update(
    @Req() req: AuthRequest,
    @Param('animalId') animalId: string,
    @Param('readingId') readingId: string,
    @Body() dto: UpdateEnvironmentReadingDto,
  ) {
    return this.readings.update(animalId, readingId, req.user.id, dto);
  }

  @Delete(':readingId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a habitat reading' })
  remove(
    @Req() req: AuthRequest,
    @Param('animalId') animalId: string,
    @Param('readingId') readingId: string,
  ): Promise<void> {
    return this.readings.remove(animalId, readingId, req.user.id);
  }
}
