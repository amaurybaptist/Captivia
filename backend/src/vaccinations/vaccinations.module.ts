import { Module } from '@nestjs/common';
import { AnimalsModule } from '../animals/animals.module';
import { VaccinationsController } from './vaccinations.controller';
import {
  VaccinationVisitController,
  VaccinationVisitGuestController,
} from './vaccination-visit.controller';
import { VaccinationsService } from './vaccinations.service';

@Module({
  imports: [AnimalsModule],
  controllers: [
    VaccinationsController,
    VaccinationVisitController,
    VaccinationVisitGuestController,
  ],
  providers: [VaccinationsService],
})
export class VaccinationsModule {}
