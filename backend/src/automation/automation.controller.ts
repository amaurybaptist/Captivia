import {
  Controller,
  Header,
  Headers,
  HttpCode,
  NotFoundException,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { isAutomationAuthorized } from './automation.config';
import { AutomationService } from './automation.service';

/** Endpoint interne sans JWT de compte : secret dédié, jamais dans l'URL. */
@ApiExcludeController()
@Controller('internal/automation')
export class AutomationController {
  constructor(private readonly automation: AutomationService) {}

  @Post('tick')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  tick(
    @Headers('authorization') authorization?: string,
  ): Promise<{ nextWakeAt: number | null }> {
    const secret = this.automation.tickSecret;
    if (!secret) throw new NotFoundException();
    if (!isAutomationAuthorized(authorization, secret)) {
      throw new UnauthorizedException();
    }
    return this.automation.tick();
  }
}
