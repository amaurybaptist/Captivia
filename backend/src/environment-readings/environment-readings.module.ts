import { Module } from '@nestjs/common';
import { EnvironmentReadingsController } from './environment-readings.controller';
import { EnvironmentReadingsService } from './environment-readings.service';

@Module({
  controllers: [EnvironmentReadingsController],
  providers: [EnvironmentReadingsService],
})
export class EnvironmentReadingsModule {}
