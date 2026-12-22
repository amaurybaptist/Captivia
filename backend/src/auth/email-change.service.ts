import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { localizedUrl } from '../mail/mail-locale';
import {
  EMAIL_CHANGE_COOLDOWN_MS,
  EMAIL_CHANGE_MAX_REQUESTS,
  EMAIL_CHANGE_TTL_MS,
  EMAIL_CHANGE_WINDOW_MS,
  normalizeEmail,
} from './auth.constants';
import { generateOpaqueToken, hashOpaqueToken } from './opaque-token';
import {
  PasswordCheckService,
  invalidPassword,
} from './password-check.service';
import { isUniqueViolation, lockUserRow } from './user-lock';

const invalidLink = () =>
  new BadRequestException({
    statusCode: 400,
    code: 'EMAIL_LINK_INVALID',
    message: 'This link is invalid or has expired. Request a new one.',
  });

const emailTaken = () =>
  new ConflictException({
    statusCode: 409,
    code: 'EMAIL_TAKEN',
    message: 'This address already belongs to an account.',
  });

const tooManyRequests = (retryAfterMs: number) =>
  new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      code: 'EMAIL_CHANGE_LIMIT',
      message: 'Too many address changes requested. Try again later.',
      retryAfter: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );

/**
 * Changement d'adresse e-mail, en deux temps : la demande (mot de passe redemandé) envoie un lien à
 * la NOUVELLE adresse et un avis à l'actuelle ; seule l'ouverture du lien change l'adresse. Une
 * faute de frappe ne peut donc pas fermer le compte à son titulaire. C'est aussi la façon de
 * corriger une adresse mal saisie à l'inscription, tant qu'elle n'est pas confirmée.
 *
 * Les lignes `EmailChangeToken` restent 24 h après usage : elles servent de journal pour le plafond
 * de demandes et permettent de répondre « déjà fait » à un lien ouvert deux fois.
 */
@Injectable()
export class EmailChangeService {
  private readonly logger = new Logger(EmailChangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly passwords: PasswordCheckService,
  ) {}

  /**
   * La réponse est la même que l'adresse visée ait ou non un compte ; seul son titulaire apprend,
   * par e-mail, qu'elle en a déjà un. `sessionId` : session à garder ouverte après le changement.
   */
  async request(
    userId: string,
    password: string,
    rawEmail: string,
    sessionId: string | null,
  ): Promise<{ pendingEmail: string }> {
    const newEmail = normalizeEmail(rawEmail);
    const checked = await this.passwords.verify(userId, password);
    if (checked.email === newEmail) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'SAME_EMAIL',
        message: 'This is already the address of this account.',
      });
    }

    // La session gardée voyage dans le jeton (haché en entier) : la table n'a pas de colonne pour
    // elle. Sans session, pas de point final : une messagerie le laisserait hors du lien.
    const token = generateOpaqueToken() + (sessionId ? `.${sessionId}` : '');
    const { user, taken } = await this.prisma.$transaction(async (tx) => {
      const user = await lockUserRow(tx, userId);
      // Mot de passe changé pendant la vérification : elle ne vaut plus.
      if (!user || user.passwordHash !== checked.passwordHash) {
        throw invalidPassword();
      }
      const now = new Date();
      const recent = await tx.emailChangeToken.findMany({
        where: {
          userId,
          createdAt: { gt: new Date(now.getTime() - EMAIL_CHANGE_WINDOW_MS) },
        },
        select: { createdAt: true },
        orderBy: { createdAt: 'desc' },
      });
      const sinceLast = recent[0]
        ? now.getTime() - recent[0].createdAt.getTime()
        : Infinity;
      if (sinceLast < EMAIL_CHANGE_COOLDOWN_MS) {
        throw tooManyRequests(EMAIL_CHANGE_COOLDOWN_MS - sinceLast);
      }
      if (recent.length >= EMAIL_CHANGE_MAX_REQUESTS) {
        const oldest = recent[EMAIL_CHANGE_MAX_REQUESTS - 1].createdAt;
        throw tooManyRequests(
          oldest.getTime() + EMAIL_CHANGE_WINDOW_MS - now.getTime(),
        );
      }
      // Un seul lien valide : la dernière adresse demandée l'emporte.
      await tx.emailChangeToken.updateMany({
        where: { userId, expiresAt: { gt: now } },
        data: { expiresAt: now },
      });
      await tx.emailChangeToken.create({
        data: {
          userId,
          newEmail,
          tokenHash: hashOpaqueToken(token),
          expiresAt: new Date(now.getTime() + EMAIL_CHANGE_TTL_MS),
          createdAt: now,
        },
      });
      const taken = await tx.user.findUnique({
        where: { email: newEmail },
        select: { locale: true },
      });
      return { user, taken };
    });

    // Sans attendre : le temps de réponse ne doit pas dépendre de l'existence de l'adresse.
    void (
      taken
        ? this.mail.sendEmailAlreadyUsed(newEmail, taken.locale)
        : this.mail.sendEmailChangeConfirmation(
            newEmail,
            user.locale,
            localizedUrl(`/confirmer-adresse?token=${token}`, user.locale),
          )
    ).catch(() => undefined);
    // Une adresse jamais confirmée peut être celle d'un inconnu : on ne lui écrit pas.
    if (user.email && user.emailVerifiedAt) {
      void this.mail
        .sendEmailChangeRequested(user.email, user.locale, newEmail)
        .catch(() => undefined);
    }
    return { pendingEmail: newEmail };
  }

  /** Applique le changement. Sans session : le lien peut être ouvert sur un autre appareil. */
  async confirm(
    token: string,
  ): Promise<{ email: string; alreadyConfirmed: boolean }> {
    const tokenHash = hashOpaqueToken(token);
    const found = await this.prisma.emailChangeToken.findUnique({
      where: { tokenHash },
      select: { userId: true },
    });
    if (!found) throw invalidLink();
    const keptSession = token.split('.')[1] || null;

    const done = await this.prisma
      .$transaction(async (tx) => {
        const user = await lockUserRow(tx, found.userId);
        const record = await tx.emailChangeToken.findUnique({
          where: { tokenHash },
        });
        if (!user || !record) throw invalidLink();
        const now = new Date();
        if (record.expiresAt.getTime() <= now.getTime()) {
          // Lien ouvert deux fois (ou pré-chargé par la messagerie) : le changement est fait.
          if (user.email === record.newEmail) {
            return { previous: null, user, email: record.newEmail };
          }
          throw invalidLink();
        }
        await tx.user.update({
          where: { id: user.id },
          data: { email: record.newEmail, emailVerifiedAt: now },
        });
        await tx.emailChangeToken.updateMany({
          where: { userId: user.id, expiresAt: { gt: now } },
          data: { expiresAt: now },
        });
        // Les liens envoyés à l'ancienne adresse ne valent plus rien.
        await tx.passwordResetToken.deleteMany({ where: { userId: user.id } });
        await tx.emailVerificationToken.deleteMany({
          where: { userId: user.id },
        });
        await tx.refreshToken.updateMany({
          where: {
            userId: user.id,
            revokedAt: null,
            ...(keptSession ? { familyId: { not: keptSession } } : {}),
          },
          data: { revokedAt: now },
        });
        return { previous: user, user, email: record.newEmail };
      })
      .catch((error: unknown) => {
        throw isUniqueViolation(error) ? emailTaken() : error;
      });

    if (done.previous) {
      this.logger.log(`Adresse e-mail modifiée (userId=${done.user.id})`);
      if (done.previous.email && done.previous.emailVerifiedAt) {
        void this.mail
          .sendEmailChanged(
            done.previous.email,
            done.previous.locale,
            done.email,
          )
          .catch(() => undefined);
      }
    }
    return { email: done.email, alreadyConfirmed: done.previous === null };
  }
}
