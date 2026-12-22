import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import type { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AttemptLimiterService } from './attempt-limiter.service';

/**
 * 401 « mot de passe incorrect ». Le code la distingue de la 401 d'une session expirée : le client
 * renouvelait mal sa session (ou affichait « mot de passe incorrect » pour un jeton périmé).
 */
export function invalidPassword(): UnauthorizedException {
  return new UnauthorizedException({
    statusCode: 401,
    code: 'INVALID_PASSWORD',
    message: 'Incorrect password.',
  });
}

/** Mot de passe redemandé avant une action sensible, essais comptés par compte. */
@Injectable()
export class PasswordCheckService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attempts: AttemptLimiterService,
  ) {}

  async verify(userId: string, password: string | undefined): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    await this.attempts.assertPasswordCheckAllowed(userId);
    const valid =
      typeof password === 'string' &&
      user.passwordHash !== null &&
      (await bcrypt.compare(password, user.passwordHash));
    if (!valid) {
      await this.attempts.passwordCheckFailed(userId);
      throw invalidPassword();
    }
    await this.attempts.passwordCheckSucceeded(userId);
    return user;
  }
}
