import { Module } from '@nestjs/common';
import { LegislationController } from './legislation.controller';
import { LegislationService } from './legislation.service';
import { SpeciesPlusService } from './services/speciesplus.service';

@Module({
  controllers: [LegislationController],
  providers: [LegislationService, SpeciesPlusService],
  exports: [LegislationService],
})
export class LegislationModule {}
