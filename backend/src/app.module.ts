import { HabitatsModule } from './habitats/habitats.module';
import { QuizModule } from './quiz/quiz.module';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ClientIpThrottlerGuard } from './common/guards/client-ip-throttler.guard';
import { envValidationSchema } from './config/env.validation';
import { GLOBAL_THROTTLE } from './config/throttle.config';
import { SpeciesModule } from './species/species.module';
import { LoggerModule } from 'nestjs-pino';
import { buildLoggerParams } from './common/logging/logger.config';
import { HealthModule } from './health/health.module';
import { CommonModule } from './common/common.module';
import { CacheModule } from './cache/cache.module';
import { TransformerModule } from './transformers/transformer.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { HealthContentModule } from './health-content/health-content.module';
import { LegislationModule } from './legislation/legislation.module';
import { FoodModule } from './food/food.module';
import { EquipmentModule } from './equipment/equipment.module';
import { AnimalsModule } from './animals/animals.module';
import { RoutinesModule } from './routines/routines.module';
import { MedicationsModule } from './medications/medications.module';
import { VetAppointmentsModule } from './vet-appointments/vet-appointments.module';
import { AnimalMeasurementsModule } from './animal-measurements/animal-measurements.module';
import { VaccinationsModule } from './vaccinations/vaccinations.module';
import { EnvironmentReadingsModule } from './environment-readings/environment-readings.module';
import { ExpensesModule } from './expenses/expenses.module';
import { BreedingModule } from './breeding/breeding.module';
import { NotificationsModule } from './notifications/notifications.module';
import { GradeModule } from './grade/grade.module';
import { AffiliateModule } from './affiliate/affiliate.module';
import { SubscriptionModule } from './subscription/subscription.module';
import { EntitlementModule } from './entitlement/entitlement.module';
import { SpeciesRoutinesModule } from './species-routines/species-routines.module';
import { AccountModule } from './account/account.module';
import { AgendaModule } from './agenda/agenda.module';
import { CarnetImportModule } from './carnet-import/carnet-import.module';
import { CareShareModule } from './care-share/care-share.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { AutomationModule } from './automation/automation.module';
import { CommunityModule } from './community/community.module';
import { RejectNullBytesMiddleware } from './common/http/reject-null-bytes.middleware';
import { ExternalHttpModule } from './external/http/external-http.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      validationOptions: { allowUnknown: true, abortEarly: false },
    }),
    // Logs structurés pino (JSON en production, pino-pretty en dev), request-id, redaction.
    LoggerModule.forRoot(buildLoggerParams()),
    // Rate limiting global par IP de visiteur (300 req/min) ; durci par @Throttle sur les routes à API externes.
    ThrottlerModule.forRoot({ throttlers: [GLOBAL_THROTTLE] }),
    // Client HTTP sortant partagé (timeout, retry, disjoncteurs) — global.
    ExternalHttpModule,
    PrismaModule,
    AuthModule,
    HealthContentModule,
    LegislationModule,
    FoodModule,
    EquipmentModule,
    AffiliateModule,
    AnimalsModule,
    CarnetImportModule,
    HabitatsModule,
    QuizModule,
    EntitlementModule,
    SubscriptionModule,
    SpeciesRoutinesModule,
    RoutinesModule,
    MedicationsModule,
    VetAppointmentsModule,
    AnimalMeasurementsModule,
    VaccinationsModule,
    EnvironmentReadingsModule,
    ExpensesModule,
    BreedingModule,
    NotificationsModule,
    GradeModule,
    AccountModule,
    AgendaModule,
    // Communauté : routes en 404 tant que COMMUNITY_ENABLED != true (export/suppression RGPD actifs).
    CommunityModule,
    CareShareModule,
    MaintenanceModule,
    AutomationModule,
    CacheModule.registerAsync(),
    TransformerModule,
    SpeciesModule,
    HealthModule,
    CommonModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ClientIpThrottlerGuard }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RejectNullBytesMiddleware).forRoutes('*path');
  }
}
