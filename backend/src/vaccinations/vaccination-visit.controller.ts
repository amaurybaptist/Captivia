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
  Logger,
  Optional,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  IsEmail,
  IsNotEmpty,
  IsDateString,
  IsArray,
  ArrayMaxSize,
  ValidateNested,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Prisma } from '@prisma/client';
import { IsValidDate } from '../animals/dto/is-valid-date.decorator';
import { IsNotInFuture, Trim, calendarDate } from '../common/dto/field-rules';
import { CreateAnimalMeasurementDto } from '../animal-measurements/dto/measurement.dto';
import { measurementData } from '../animal-measurements/animal-measurements.service';
import { CreateMedicationDto } from '../medications/dto/medication.dto';
import { medicationData } from '../medications/medications.service';
import { CreateHealthRecordDto } from '../animals/dto/health-record.dto';
import { healthRecordData } from '../animals/animal-health.service';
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
import { CareChanges } from '../notifications/care-changes';
import { PushDispatcher } from '../notifications/push-dispatcher';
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

class ClinicalVisit extends VisitToken {
  @IsOptional()
  @Matches(/^\d{8}$/)
  professionalCode?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  vetName?: string;

  @IsDateString()
  @IsValidDate()
  @IsNotInFuture()
  date: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  reason: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CreateVaccinationDto)
  vaccination?: CreateVaccinationDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => CreateAnimalMeasurementDto)
  measurement?: CreateAnimalMeasurementDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CreateMedicationDto)
  medications?: CreateMedicationDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CreateHealthRecordDto)
  records?: CreateHealthRecordDto[];

  @IsOptional()
  @IsDateString()
  @IsValidDate()
  followUp?: string;
}

type VisitIdentity = {
  fullName: string;
  country: string;
  registrationNumber: string;
};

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
  private readonly logger = new Logger(VaccinationVisitGuestController.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly animals: AnimalsService,
    private readonly mail: MailService,
    private readonly labels: VaccineLabelService,
    @Optional() private readonly changes?: CareChanges,
    @Optional() private readonly push?: PushDispatcher,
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
    return this.consume(dto, async (tx, animalId, professional) => {
      await tx.vaccination.create({
        data: {
          animalId,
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
    });
  }

  /** Une consultation et ses actes sont écrits ensemble ; tout rappel vient des tables habituelles. */
  @Post('submit-care')
  @Header('Cache-Control', 'no-store')
  async submitCare(@Body() dto: ClinicalVisit) {
    if (!dto.professionalCode && !dto.vetName) throw new BadRequestException();
    if (
      dto.vaccination &&
      (!dto.vaccination.batchNumber || dto.vaccination.date !== dto.date)
    )
      throw new BadRequestException();
    if (dto.measurement && dto.measurement.measuredAt !== dto.date)
      throw new BadRequestException();
    if (dto.records?.some((r) => r.type === 'vaccine' || r.date !== dto.date))
      throw new BadRequestException();
    if (dto.followUp && new Date(dto.followUp) <= new Date())
      throw new BadRequestException();
    const vaccine = dto.vaccination ? vaccinationData(dto.vaccination) : null;
    const measurement = dto.measurement
      ? measurementData(dto.measurement)
      : null;
    const medications = (dto.medications ?? []).map(medicationData);
    const records = (dto.records ?? []).map(healthRecordData);
    return this.consume(dto, async (tx, animalId, professional) => {
      const vetName = professional?.fullName ?? dto.vetName!;
      const submittedAt = new Date();
      const provenance = {
        visitSubmittedAt: submittedAt,
        professionalName: vetName,
        ...(professional
          ? {
              professionalVerifiedAt: submittedAt,
              professionalNumber: professional.registrationNumber,
              professionalCountry: professional.country,
            }
          : {}),
      };
      await tx.vetAppointment.create({
        data: {
          animalId,
          vetName,
          date: calendarDate(dto.date),
          reason: dto.reason,
          notes: dto.notes,
          status: 'done',
          reminderDays: [],
          reminderHours: null,
          ...provenance,
        },
      });
      if (vaccine)
        await tx.vaccination.create({
          data: {
            animalId,
            ...vaccine,
            vetName,
            visitSubmittedAt: submittedAt,
            ...(professional
              ? {
                  professionalVerifiedAt: submittedAt,
                  professionalNumber: professional.registrationNumber,
                  professionalCountry: professional.country,
                }
              : {}),
          },
        });
      if (measurement)
        await tx.animalMeasurement.create({
          data: { animalId, ...measurement, ...provenance },
        });
      for (const medication of medications)
        await tx.medication.create({
          data: { animalId, ...medication, ...provenance },
        });
      for (const record of records)
        await tx.animalHealthRecord.create({
          data: { animalId, ...record, ...provenance },
        });
      if (dto.followUp)
        await tx.vetAppointment.create({
          data: {
            animalId,
            vetName,
            date: new Date(dto.followUp),
            status: 'scheduled',
            ...provenance,
          },
        });
    });
  }

  private async consume(
    dto: VisitToken & { professionalCode?: string },
    apply: (
      tx: Prisma.TransactionClient,
      animalId: string,
      professional: VisitIdentity | null,
    ) => Promise<void>,
  ) {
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
        let professional: VisitIdentity | null = null;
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
        await apply(tx, visit.animalId, professional);
        verified = Boolean(professional);
      },
    );
    this.changes?.mark(visit.animal.userId);
    // L'écriture est déjà validée : une panne de notification ne doit jamais provoquer un rejeu.
    if (this.push) {
      try {
        await this.notifyOwner(visit.animal.userId, visit.animalId);
      } catch {
        this.logger.warn('Notification de visite non envoyée');
      }
    }
    return { saved: true, verified };
  }

  private async notifyOwner(userId: string, animalId: string) {
    const owner = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        locale: true,
        email: true,
        emailVerifiedAt: true,
        notificationPreferences: { select: { deliveryChannel: true } },
      },
    });
    const channel = owner?.notificationPreferences[0]?.deliveryChannel;
    // Pas de création de préférence ni d'envoi vers une adresse non vérifiée.
    if (!owner || !channel) return;
    const bodies: Record<string, string> = {
      fr: 'Une visite a été enregistrée dans votre carnet de santé. Ouvrez Captivia pour la consulter.',
      en: 'A visit was recorded in your health record. Open Captivia to review it.',
      es: 'Se ha registrado una visita en su cartilla de salud. Abra Captivia para consultarla.',
      de: 'Ein Besuch wurde im Gesundheitsheft erfasst. Öffnen Sie Captivia, um ihn anzusehen.',
      it: 'Una visita è stata registrata nel libretto sanitario. Apra Captivia per consultarla.',
      pt: 'Foi registada uma consulta no boletim de saúde. Abra o Captivia para a consultar.',
    };
    const body = bodies[owner.locale] ?? bodies.fr;
    if (channel === 'push' || channel === 'both')
      await this.push?.deliver(userId, {
        title: 'Captivia',
        body,
        data: { clinicalAnimalId: animalId, locale: owner.locale },
      });
    if (
      (channel === 'email' || channel === 'both') &&
      owner.email &&
      owner.emailVerifiedAt &&
      !this.mail.simulated
    )
      await this.mail.send({
        to: owner.email,
        subject: 'Captivia',
        text: body,
        html: '<p>' + body + '</p>',
      });
  }
}
