import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OperatorGuard } from '../common/guards/operator.guard';
import { readFeatureStatus } from '../config/feature-status';
import { getRelease } from '../config/release';
import { ExternalHttpService } from '../external/http/external-http.service';

/** Ce qui est éteint et quels fournisseurs ne répondent plus : réservé aux opérateurs. */
@ApiTags('health')
@Controller('health/diagnostics')
@UseGuards(JwtAuthGuard, OperatorGuard)
@ApiBearerAuth()
export class DiagnosticsController {
  constructor(private readonly http: ExternalHttpService) {}

  @Get()
  @ApiOperation({ summary: 'Feature and provider status (operators only)' })
  @ApiResponse({ status: 200, description: 'Diagnostics' })
  @ApiResponse({ status: 403, description: 'Operator role required' })
  read() {
    return {
      version: getRelease() ?? 'dev',
      uptimeSeconds: Math.round(process.uptime()),
      features: readFeatureStatus(),
      // Un fournisseur jamais appelé depuis le démarrage n'apparaît pas.
      providers: this.http.circuitStates(),
    };
  }
}
