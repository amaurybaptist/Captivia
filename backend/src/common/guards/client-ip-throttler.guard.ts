import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { clientRateLimitKey } from '../http/client-ip';

/** Filet global (et `@Throttle`) : compté par visiteur, comme les autres limites (`clientIp`). */
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Record<string, unknown>): Promise<string> {
    return Promise.resolve(clientRateLimitKey(req as unknown as Request));
  }
}
