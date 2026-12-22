import { Module } from '@nestjs/common';
import { AnimalsModule } from '../animals/animals.module';
import { CarnetImportController } from './carnet-import.controller';
import { CarnetImportService } from './carnet-import.service';

@Module({
  imports: [AnimalsModule],
  controllers: [CarnetImportController],
  providers: [CarnetImportService],
})
export class CarnetImportModule {}
