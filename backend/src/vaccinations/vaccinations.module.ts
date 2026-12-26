import { Module } from '@nestjs/common';
import { AnimalsModule } from '../animals/animals.module';
import { VaccinationsController } from './vaccinations.controller';
import {
  VaccinationVisitController,
  VaccinationVisitGuestController,
} from './vaccination-visit.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { MailModule } from '../mail/mail.module';
import { VeterinarianAdminController } from './veterinarian-admin.controller';
import { VaccineLabelService } from './vaccine-label.service';
import { VaccinationsService } from './vaccinations.service';

@Module({
  imports: [AnimalsModule, MailModule, NotificationsModule],
  controllers: [
    VaccinationsController,
    VaccinationVisitController,
    VaccinationVisitGuestController,
    VeterinarianAdminController,
  ],
  providers: [VaccinationsService, VaccineLabelService],
})
export class VaccinationsModule {}
