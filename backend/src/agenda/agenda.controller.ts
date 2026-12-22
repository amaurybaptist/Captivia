import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GuestForbidden, NoGuestGuard } from '../common/guest';
import { GradeService } from '../grade/grade.service';
import { AgendaService } from './agenda.service';
import { AgendaFeedQueryDto, AgendaQueryDto } from './dto/agenda-query.dto';
import {
  OccurrenceStatusBatchDto,
  OccurrenceStatusDto,
} from './dto/occurrence-status.dto';

@ApiTags('agenda')
@Controller('users/me')
export class AgendaController {
  constructor(
    private readonly agendaService: AgendaService,
    private readonly gradeService: GradeService,
  ) {}

  @Get('agenda')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Agenda des soins',
    description:
      "Soins de tous les animaux suivis (routines, médicaments en cours, rappels de vaccin, RDV vétérinaires), triés par date, avec leur statut. Période max 366 jours. `view=full` ajoute les rappels personnels et les soins oubliés des 7 derniers jours ; `reminders=1` la liste des rappels à programmer sur l'appareil.",
  })
  @ApiQuery({
    name: 'from',
    required: false,
    description:
      "YYYY-MM-DD, jour local du fuseau du compte (défaut : aujourd'hui)",
  })
  @ApiQuery({
    name: 'to',
    required: false,
    description: 'YYYY-MM-DD inclus (défaut : from + 29 jours)',
  })
  @ApiQuery({
    name: 'animalId',
    required: false,
    description: 'Un seul animal',
  })
  @ApiQuery({ name: 'view', required: false, enum: ['full'] })
  @ApiQuery({ name: 'reminders', required: false, enum: ['1'] })
  @ApiResponse({ status: 200, description: "Éléments de l'agenda" })
  @ApiResponse({
    status: 400,
    description: 'Bornes invalides ou période > 366 jours',
  })
  async getAgenda(
    @Request() req: { user: { id: string } },
    @Query() query: AgendaQueryDto,
  ) {
    return this.agendaService.getAgenda(
      req.user.id,
      query.from,
      query.to,
      new Date(),
      {
        animalId: query.animalId,
        full: query.view === 'full',
        reminders: query.reminders === '1',
        locale: query.locale,
      },
    );
  }

  @Get('agenda/overview')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Repères de santé de tous les animaux suivis',
    description:
      'Deux dernières pesées, traitements en cours, dernière injection de chaque vaccin et prochain rendez-vous (sans limite de date), pour tous les animaux non archivés.',
  })
  async getOverview(@Request() req: { user: { id: string } }) {
    return this.agendaService.getOverview(req.user.id);
  }

  @Put('agenda/occurrences')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Statut d’un soin : fait, ignoré, ou de nouveau à faire',
    description:
      'Idempotent. Le soin est désigné par `type`, `sourceId` et `date` de l’élément d’agenda ; points et historique suivent dans la même transaction et sont repris par `pending`.',
  })
  @ApiResponse({ status: 200, description: 'Statut enregistré' })
  @ApiResponse({ status: 404, description: 'Aucun soin prévu à cet instant' })
  async setOccurrence(
    @Request() req: { user: { id: string } },
    @Body() body: OccurrenceStatusDto,
  ) {
    const [occurrence] = await this.changeStatuses(req.user.id, [body]);
    return { occurrence, grade: await this.gradeService.getGrade(req.user.id) };
  }

  @Put('agenda/occurrences/batch')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Statut de plusieurs soins (100 au plus), tout ou rien',
  })
  async setOccurrences(
    @Request() req: { user: { id: string } },
    @Body() body: OccurrenceStatusBatchDto,
  ) {
    const occurrences = await this.changeStatuses(
      req.user.id,
      body.occurrences,
    );
    return {
      occurrences,
      grade: await this.gradeService.getGrade(req.user.id),
    };
  }

  private changeStatuses(userId: string, changes: OccurrenceStatusDto[]) {
    if (
      changes.some(
        (c) => typeof c.snoozeMinutes === 'number' && c.status !== 'pending',
      )
    ) {
      throw new BadRequestException(
        'snoozeMinutes requires the status "pending"',
      );
    }
    return this.gradeService.setOccurrenceStatuses(userId, changes);
  }

  @Get('agenda.ics')
  @ApiOperation({
    summary: "Flux iCalendar (RFC 5545) de l'agenda",
    description:
      "Authentifié par le jeton personnel `token` (révocable), pour l'abonnement depuis un calendrier externe.",
  })
  @ApiQuery({ name: 'token', required: true })
  @ApiQuery({
    name: 'alarms',
    required: false,
    enum: ['0', '1'],
    description: '0 : sans alerte sur les rendez-vous et les vaccins',
  })
  @ApiResponse({ status: 200, description: 'text/calendar' })
  @ApiResponse({
    status: 401,
    description: 'Jeton absent, invalide ou révoqué',
  })
  async getFeed(
    @Query() query: AgendaFeedQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ics = await this.agendaService.getFeedByToken(
      query.token,
      new Date(),
      { alarms: query.alarms !== '0' },
    );
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'inline; filename="captivia-agenda.ics"',
    );
    // Le lien est un secret : jamais de cache partagé ni d'indexation.
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Robots-Tag', 'noindex');
    return ics;
  }

  @Get('agenda/calendar-token')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      "Un lien de calendrier est-il actif ? (le jeton lui-même n'est jamais relu)",
  })
  async getTokenStatus(@Request() req: { user: { id: string } }) {
    return { active: await this.agendaService.hasCalendarToken(req.user.id) };
  }

  @Post('agenda/calendar-token')
  @HttpCode(201)
  // Mode invité : s'abonner au flux ICS exige un compte (403 GUEST_ACCOUNT).
  @UseGuards(JwtAuthGuard, NoGuestGuard)
  @GuestForbidden('calendar_feed')
  @ApiBearerAuth()
  @ApiOperation({
    summary: '(Re)génère le jeton du flux iCalendar',
    description:
      "Le jeton n'est renvoyé qu'une fois ; l'ancien lien est invalidé immédiatement.",
  })
  async regenerateToken(@Request() req: { user: { id: string } }) {
    const { token, feedPath } =
      await this.agendaService.regenerateCalendarToken(req.user.id);
    return { active: true, token, feedPath };
  }

  @Delete('agenda/calendar-token')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Révoque le jeton : le flux iCalendar cesse de fonctionner',
  })
  async revokeToken(@Request() req: { user: { id: string } }) {
    await this.agendaService.revokeCalendarToken(req.user.id);
    return { active: false };
  }
}
