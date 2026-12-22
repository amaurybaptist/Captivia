import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { lockUserRow } from './user-lock';
import { DeviceDescription, describeUserAgent } from './user-agent';

export interface SessionView {
  id: string;
  device: DeviceDescription;
  /** Dernier renouvellement de la session : au plus 30 minutes avant la dernière activité. */
  lastActiveAt: Date;
  current: boolean;
}

/** Appareils connectés : une session = une famille de refresh tokens encore valable. */
@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    userId: string,
    currentSessionId: string | null,
  ): Promise<SessionView[]> {
    const active = await this.prisma.refreshToken.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { familyId: true, createdAt: true, userAgent: true },
      orderBy: { createdAt: 'desc' },
    });
    return active
      .map((row) => ({
        id: row.familyId,
        device: describeUserAgent(row.userAgent),
        lastActiveAt: row.createdAt,
        current: row.familyId === currentSessionId,
      }))
      .sort((a, b) => Number(b.current) - Number(a.current));
  }

  /** Déconnecte un appareil du compte. L'accès cesse à la requête suivante (cf. JwtStrategy). */
  async revoke(userId: string, sessionId: string): Promise<void> {
    const count = await this.prisma.$transaction(async (tx) => {
      await lockUserRow(tx, userId);
      const res = await tx.refreshToken.updateMany({
        where: { userId, familyId: sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return res.count;
    });
    if (count === 0) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'SESSION_NOT_FOUND',
        message: 'Session not found.',
      });
    }
  }
}
