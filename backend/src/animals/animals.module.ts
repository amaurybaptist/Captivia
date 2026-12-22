import { Module } from '@nestjs/common';
import { AnimalsController } from './animals.controller';
import { AnimalsService } from './animals.service';
import { AnimalHealthController } from './animal-health.controller';
import { AnimalHealthService } from './animal-health.service';
import { PublicAnimalController } from './public-animal.controller';
import { CarnetExportController } from './carnet-export.controller';
import { CarnetExportService } from './carnet-export.service';
import { LostNoticeController } from './lost-notice.controller';
import { LostNoticeService } from './lost-notice.service';
import { PublicAnimalService } from './public-animal.service';
import { SpeciesModule } from '../species/species.module';
import { MailModule } from '../mail/mail.module';

@Module({
  // Fiche espèce garantie avant la création / le changement d'espèce d'un animal (audit 5).
  imports: [SpeciesModule, MailModule],
  controllers: [
    AnimalsController,
    AnimalHealthController,
    PublicAnimalController,
    CarnetExportController,
    LostNoticeController,
  ],
  providers: [
    AnimalsService,
    AnimalHealthService,
    CarnetExportService,
    PublicAnimalService,
    LostNoticeService,
  ],
  // Avis de recherche : la maintenance quotidienne demande « Toujours perdu ? ».
  exports: [AnimalsService, LostNoticeService],
})
export class AnimalsModule {}
