import { Module } from '@nestjs/common';
import { HealthContentController } from './health-content.controller';
import { HealthContentService } from './health-content.service';
import { PubmedService } from './services/pubmed.service';

@Module({
  controllers: [HealthContentController],
  providers: [HealthContentService, PubmedService],
  exports: [HealthContentService],
})
export class HealthContentModule {}
