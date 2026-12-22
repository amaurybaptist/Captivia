import { Module } from '@nestjs/common';
import { SpeciesController } from './species.controller';
import { SpeciesService } from './species.service';
import { SpeciesProfileService } from './species-profile.service';
import { SpeciesCatalogService } from './species-catalog.service';
import { CacheModule } from '../cache/cache.module';
import { TransformerModule } from '../transformers/transformer.module';
import { FilterModule } from '../filters/filter.module';
import { ExternalModule } from '../external/external.module';
import {
  CatalogRateLimitGuard,
  RateLimitGuard,
} from '../common/guards/rate-limit.guard';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [
    CacheModule,
    TransformerModule,
    FilterModule,
    ExternalModule,
    PrismaModule,
  ],
  controllers: [SpeciesController],
  providers: [
    SpeciesService,
    SpeciesProfileService,
    SpeciesCatalogService,
    RateLimitGuard,
    CatalogRateLimitGuard,
  ],
  exports: [SpeciesService, SpeciesProfileService, SpeciesCatalogService],
})
export class SpeciesModule {}
