import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Req,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PremiumGuard } from '../common/guards/premium.guard';
import { BreedingService } from './breeding.service';
import {
  CreateBreedingRecordDto,
  UpdateBreedingRecordDto,
} from './dto/breeding-record.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

type AuthRequest = { user: { id: string } };

@ApiTags('animals')
@Controller('users/me/animals/:animalId/breeding')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class BreedingController {
  constructor(private readonly breedingService: BreedingService) {}

  @Get()
  @ApiOperation({
    summary: 'List breeding records for an animal (sorted by date desc)',
  })
  @ApiParam({ name: 'animalId', description: 'Animal ID' })
  async findAll(
    @Req() req: AuthRequest,
    @Param('animalId') animalId: string,
    @Query() page: PaginationQueryDto,
  ) {
    return this.breedingService.findAll(animalId, req.user.id, page);
  }

  @Post()
  @UseGuards(PremiumGuard)
  @ApiOperation({
    summary: 'Add a breeding record (heat, mating, pregnancy, birth, weaning)',
  })
  @ApiParam({ name: 'animalId', description: 'Animal ID' })
  async create(
    @Req() req: AuthRequest,
    @Param('animalId') animalId: string,
    @Body() dto: CreateBreedingRecordDto,
  ) {
    return this.breedingService.create(animalId, req.user.id, dto);
  }

  @Patch(':recordId')
  @UseGuards(PremiumGuard)
  @ApiOperation({ summary: 'Update a breeding record' })
  @ApiParam({ name: 'animalId', description: 'Animal ID' })
  @ApiParam({ name: 'recordId', description: 'Breeding record ID' })
  async update(
    @Req() req: AuthRequest,
    @Param('animalId') animalId: string,
    @Param('recordId') recordId: string,
    @Body() dto: UpdateBreedingRecordDto,
  ) {
    return this.breedingService.update(animalId, recordId, req.user.id, dto);
  }

  @Delete(':recordId')
  @ApiOperation({ summary: 'Delete a breeding record' })
  @ApiParam({ name: 'animalId', description: 'Animal ID' })
  @ApiParam({ name: 'recordId', description: 'Breeding record ID' })
  async remove(
    @Req() req: AuthRequest,
    @Param('animalId') animalId: string,
    @Param('recordId') recordId: string,
  ) {
    return this.breedingService.remove(animalId, recordId, req.user.id);
  }
}
