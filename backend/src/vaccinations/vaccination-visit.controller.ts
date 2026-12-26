import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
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
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { NoGuestGuard, GuestForbidden } from '../common/guest';
import {
  CareShareRateLimitGuard,
  VaccineLabelRateLimitGuard,
} from '../common/guards/rate-limit.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AnimalsService } from '../animals/animals.service';
import { CreateVaccinationDto } from './dto/vaccination.dto';
import { vaccinationData } from './vaccinations.service';
import { MailService } from '../mail/mail.service';
import { LabelPhotoDto, VaccineLabelService } from './vaccine-label.service';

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
class VisitLabel extends LabelPhotoDto {
  @IsString()
  @Matches(validToken)
  token: string;
}
class VisitChallenge extends VisitToken {
  @IsEmail()
  @MaxLength(254)
  email: string;
  @IsIn(['fr', 'en', 'es', 'de', 'it', 'pt'])
  locale: string;
}
class VisitSubmission extends CreateVaccinationDto {
  @IsOptional()
  @Matches(/^\d{8}$/)
  professionalCode?: string;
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
    private readonly labels: VaccineLabelService,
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
        update: {
          tokenHash: hash(token),
          expiresAt,
          professionalId: null,
          challengeHash: null,
          challengeSentAt: null,
          challengeExpiresAt: null,
          challengeAttempts: 0,
        },
      }),
    );
    return {
      url: `${this.animals.buildAppUrl('/vaccination', dto.locale)}#${token}`,
      expiresAt,
    };
  }

  @Post('label')
  @UseGuards(VaccineLabelRateLimitGuard)
  @Header('Cache-Control', 'no-store')
  async label(
    @Req() req: { user: { id: string } },
    @Param('animalId') animalId: string,
    @Body() dto: LabelPhotoDto,
  ) {
    await this.animals.assertOwned(animalId, req.user.id);
    return this.labels.read(dto.photo);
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
    private readonly mail: MailService,
    private readonly labels: VaccineLabelService,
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

  @Post('label')
  @UseGuards(VaccineLabelRateLimitGuard)
  @Header('Cache-Control', 'no-store')
  async label(@Body() dto: VisitLabel) {
    await this.view(dto);
    return this.labels.read(dto.photo);
  }

  @Post('professional-code')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async code(@Body() dto: VisitChallenge) {
    if (this.mail.simulated) throw new ServiceUnavailableException();
    await this.view(dto); // Ne jamais engager le quota d'un praticien sans lien actif.
    const now = new Date();
    const tokenHash = hash(dto.token);
    const code = String(randomInt(10000000, 100000000));
    const challengeHash = hash(dto.token + ':' + code);
    const sentTo = await this.prisma.$transaction(async (tx) => {
      const vet = await tx.verifiedVeterinarian.findUnique({
        where: { email: dto.email.trim().toLowerCase() },
      });
      if (!vet) return null;
      const cooldown = new Date(now.getTime() - 60000);
      // Verrou professionnel d'abord (ordre identique à la révocation/validation).
      const held = await tx.verifiedVeterinarian.updateMany({
        where: {
          id: vet.id,
          revokedAt: null,
          expiresAt: { gt: now },
          OR: [{ lastCodeSentAt: null }, { lastCodeSentAt: { lte: cooldown } }],
        },
        data: { lastCodeSentAt: now },
      });
      if (!held.count) return null;
      const challenge = await tx.vaccinationVisit.updateMany({
        where: {
          tokenHash,
          expiresAt: { gt: now },
          animal: { archivedAt: null },
          OR: [
            { challengeSentAt: null },
            { challengeSentAt: { lte: cooldown } },
          ],
        },
        data: {
          professionalId: vet.id,
          challengeHash,
          challengeExpiresAt: new Date(now.getTime() + 10 * 60000),
          challengeSentAt: now,
          challengeAttempts: 0,
        },
      });
      return challenge.count ? vet.email : null;
    });
    // Réponse identique si le professionnel est inconnu, révoqué ou en délai de renvoi.
    if (sentTo) {
      const titles: Record<string, string> = {
        fr: 'Code de validation vétérinaire Captivia',
        en: 'Captivia veterinary verification code',
        es: 'Código de verificación veterinaria Captivia',
        de: 'Captivia tierärztlicher Bestätigungscode',
        it: 'Codice di verifica veterinaria Captivia',
        pt: 'Código de verificação veterinária Captivia',
      };
      const title = titles[dto.locale] ?? titles.fr;
      const result = await this.mail.send({
        to: sentTo,
        subject: title,
        text: title + ': ' + code + ' (10 min)',
        html:
          '<p>' + title + '</p><p><strong>' + code + '</strong> (10 min)</p>',
      });
      if (!result.sent || result.simulated) {
        await this.prisma.vaccinationVisit.updateMany({
          where: { tokenHash, challengeHash },
          data: { challengeHash: null, challengeExpiresAt: null },
        });
      }
    }
    return { requested: true };
  }

  @Post('submit')
  @Header('Cache-Control', 'no-store')
  async submit(@Body() dto: VisitSubmission) {
    if (!dto.batchNumber || (!dto.vetName && !dto.professionalCode))
      throw new BadRequestException();
    const data = vaccinationData(dto);
    const tokenHash = hash(dto.token);
    const visit = await this.prisma.vaccinationVisit.findUnique({
      where: { tokenHash },
      select: {
        animalId: true,
        professionalId: true,
        animal: { select: { userId: true } },
      },
    });
    if (!visit) throw new NotFoundException();
    const now = new Date();
    const proofHash = dto.professionalCode
      ? hash(dto.token + ':' + dto.professionalCode)
      : null;
    if (proofHash) {
      // Comptage persistant hors transaction de création : un mauvais code ne doit pas annuler le compteur.
      const attempt = await this.prisma.vaccinationVisit.updateMany({
        where: {
          tokenHash,
          professionalId: { not: null },
          challengeExpiresAt: { gt: now },
          expiresAt: { gt: now },
          challengeAttempts: { lt: 5 },
        },
        data: { challengeAttempts: { increment: 1 } },
      });
      if (!attempt.count) throw new ForbiddenException();
    }
    let verified = false;
    await this.animals.editRecord(
      visit.animalId,
      visit.animal.userId,
      async (tx) => {
        let professional: {
          fullName: string;
          country: string;
          registrationNumber: string;
        } | null = null;
        if (proofHash) {
          if (!visit.professionalId) throw new ForbiddenException();
          const approved = await tx.verifiedVeterinarian.updateMany({
            where: {
              id: visit.professionalId,
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
            data: { lastUsedAt: new Date() },
          });
          if (!approved.count) throw new ForbiddenException();
          professional = await tx.verifiedVeterinarian.findUnique({
            where: { id: visit.professionalId },
            select: { fullName: true, country: true, registrationNumber: true },
          });
          if (!professional) throw new ForbiddenException();
        }
        // Consommation atomique : une seule écriture, même en cas de double clic ou de rejeu.
        const consumed = await tx.vaccinationVisit.deleteMany({
          where: {
            animalId: visit.animalId,
            tokenHash,
            expiresAt: { gt: new Date() },
            ...(proofHash
              ? {
                  professionalId: visit.professionalId,
                  challengeHash: proofHash,
                  challengeExpiresAt: { gt: new Date() },
                }
              : {}),
          },
        });
        if (consumed.count !== 1) {
          if (proofHash) throw new ForbiddenException();
          throw new NotFoundException();
        }
        await tx.vaccination.create({
          data: {
            animalId: visit.animalId,
            ...data,
            visitSubmittedAt: new Date(),
            ...(professional
              ? {
                  vetName: professional.fullName,
                  professionalVerifiedAt: new Date(),
                  professionalNumber: professional.registrationNumber,
                  professionalCountry: professional.country,
                }
              : {}),
          },
        });
        verified = Boolean(professional);
      },
    );
    return { saved: true, verified };
  }
}
