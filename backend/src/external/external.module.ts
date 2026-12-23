import { Module } from '@nestjs/common';
import { GbifService } from './gbif.service';
import { ExternalHttpModule } from './http/external-http.module';

@Module({
  imports: [ExternalHttpModule],
  providers: [GbifService],
  exports: [GbifService],
})
export class ExternalModule {}
