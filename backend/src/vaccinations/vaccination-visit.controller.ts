import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsIn, IsString, Matches } from 'class-validator';
import { createHash, randomBytes } from 'node:crypto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { NoGuestGuard, GuestForbidden } from '../common/guest';
import { CareShareRateLimitGuard } from '../common/guards/rate-limit.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AnimalsService } from '../animals/animals.service';
import { CreateVaccinationDto } from './dto/vaccination.dto';
import { vaccinationData } from './vaccinations.service';

const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');
const validToken = /^[a-f0-9]{64}$/;
class VisitLocale {
  @IsIn(['fr', 'en', 'es', 'de', 'it', 'pt'])
  locale: string;
}
class VisitToken {
  @IsString()
  @Matches(validToken)
  token: string;
}
class VisitSubmission extends CreateVaccinationDto {
  @IsString()
  @Matches(validToken)
  token: string;
}

@Controller('users/me/animals/:animalId/vaccination-visit')
@UseGuards(JwtAuthGuard, NoGuestGuard)
@GuestForbidden('care_share')
export class VaccinationVisitController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animals: AnimalsService,
  ) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  async create(
    @Req() req: { user: { id: string } },
    @Param('animalId') animalId: string,
    @Body() dto: VisitLocale,
  ) {
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await this.animals.editRecord(animalId, req.user.id, (tx) =>
      tx.vaccinationVisit.upsert({
        where: { animalId },
        create: { animalId, tokenHash: hash(token), expiresAt },
        update: { tokenHash: hash(token), expiresAt },
      }),
    );
    return {
      url: `${this.animals.buildAppUrl('/vaccination', dto.locale)}#${token}`,
      expiresAt,
    };
  }

  @Delete()
  @HttpCode(204)
  async revoke(
    @Req() req: { user: { id: string } },
    @Param('animalId') animalId: string,
  ) {
    await this.animals.assertOwned(animalId, req.user.id);
    await this.prisma.vaccinationVisit.deleteMany({ where: { animalId } });
  }
}

@Controller('public/vaccination-visit')
@UseGuards(CareShareRateLimitGuard)
export class VaccinationVisitGuestController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animals: AnimalsService,
  ) {}

  @Post('view')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async view(@Body() dto: VisitToken) {
    const visit = await this.prisma.vaccinationVisit.findUnique({
      where: { tokenHash: hash(dto.token) },
      select: {
        expiresAt: true,
        animal: { select: { name: true, archivedAt: true } },
      },
    });
    if (!visit || visit.expiresAt <= new Date() || visit.animal.archivedAt)
      throw new NotFoundException();
    return { name: visit.animal.name, expiresAt: visit.expiresAt };
  }

  @Post('submit')
  @Header('Cache-Control', 'no-store')
  async submit(@Body() dto: VisitSubmission) {
    if (!dto.batchNumber || !dto.vetName) throw new BadRequestException();
    const data = vaccinationData(dto);
    const tokenHash = hash(dto.token);
    const visit = await this.prisma.vaccinationVisit.findUnique({
      where: { tokenHash },
      select: { animalId: true, animal: { select: { userId: true } } },
    });
    if (!visit) throw new NotFoundException();
    await this.animals.editRecord(
      visit.animalId,
      visit.animal.userId,
      async (tx) => {
        // Consommation atomique : une seule écriture, même en cas de double clic ou de rejeu.
        const consumed = await tx.vaccinationVisit.deleteMany({
          where: {
            animalId: visit.animalId,
            tokenHash,
            expiresAt: { gt: new Date() },
          },
        });
        if (consumed.count !== 1) throw new NotFoundException();
        await tx.vaccination.create({
          data: {
            animalId: visit.animalId,
            ...data,
            visitSubmittedAt: new Date(),
          },
        });
      },
    );
    return { saved: true };
  }
}
