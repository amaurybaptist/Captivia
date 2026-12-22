import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { localizedUrl } from '../mail/mail-locale';
import { Prisma, User } from '@prisma/client';
import {
  entitledSubscriptionsSelect,
  hasLegacyOperatorEmailsEnv,
} from '../common/operators';
import { DEFAULT_TIMEZONE } from '../common/timezone';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { CreateGuestDto, UpgradeGuestDto } from './dto/guest.dto';
import { GuestAccountException } from '../common/guest';
import { AttemptLimiterService } from './attempt-limiter.service';
import { generateOpaqueToken, hashOpaqueToken } from './opaque-token';
import {
  PasswordCheckService,
  invalidPassword,
} from './password-check.service';
import { assertNewPassword } from './password-policy';
import { toPublicUser } from './public-user';
import { LockedUser, isUniqueViolation, lockUserRow } from './user-lock';
import {
  BCRYPT_ROUNDS,
  CURRENT_TERMS_VERSION,
  EMAIL_VERIFICATION_MAX_SENDS,
  EMAIL_VERIFICATION_RESEND_COOLDOWN_MS,
  EMAIL_VERIFICATION_SEND_WINDOW_MS,
  EMAIL_VERIFICATION_TTL_MS,
  LAST_ACTIVE_TOUCH_INTERVAL_MS,
  PASSWORD_RESET_TTL_MS,
  REFRESH_REPLAY_GRACE_MS,
  normalizeEmail,
  refreshTokenTtlMs,
} from './auth.constants';

/** Paire de jetons renvoyée par login / register / refresh / change-password (W1-01). */
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

/** Contexte de la requête qui émet une session (journalisé avec le refresh token). */
export interface SessionContext {
  userAgent?: string | null;
  /** Clé de limitation du visiteur (`clientRateLimitKey`) : jamais enregistrée. */
  ip?: string;
}

/** Contenu signé des access tokens. */
export interface JwtPayload {
  sub: string;
  /** null pour un compte invité (aucune adresse). Jamais utilisé pour l'autorisation. */
  email: string | null;
  /** Copie de User.tokenVersion au moment de l'émission (absent = 0 pour les tokens émis avant W1-01). */
  tokenVersion?: number;
  /** Session (famille de refresh tokens) qui a émis ce jeton ; absent des jetons antérieurs. */
  sid?: string;
}

/**
 * Hash bcrypt (coût 10) d'une valeur aléatoire jetée : comparé au mot de passe
 * quand l'email est inconnu, pour que le login prenne le même temps que pour
 * un compte existant (anti-énumération par chronométrage).
 */
const DUMMY_PASSWORD_HASH =
  '$2a$10$MBPc/x/JPOw4fhNyVfFZG.3Q6EEtIdZvE1adpXfDvi4lPI.ILPCy.';

const RESET_REQUESTED_MESSAGE =
  'Si un compte existe pour cet email, un lien de réinitialisation a été envoyé.';

/** Empreinte d'un lien de réinitialisation : même calcul que les autres tokens opaques. */
export const hashResetToken = hashOpaqueToken;

const INVALID_REFRESH_MESSAGE = 'Session expirée. Veuillez vous reconnecter.';

type RefreshOutcome =
  | { status: 'ok'; user: LockedUser; familyId: string }
  | { status: 'invalid' }
  | { status: 'revoked'; reason: string; count: number };

const tooManyVerificationEmails = (message: string, retryAfterMs: number) =>
  new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      message,
      retryAfter: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
    private readonly attempts: AttemptLimiterService,
    private readonly passwords: PasswordCheckService,
  ) {}

  onModuleInit(): void {
    if (hasLegacyOperatorEmailsEnv()) {
      this.logger.warn(
        "OPERATOR_EMAILS / OPERATOR_EMAIL est obsolète et n'accorde plus aucun droit. " +
          'Promouvez les opérateurs avec : npm run operator:set -- <email>',
      );
    }
  }

  async register(registerDto: RegisterDto, context: SessionContext = {}) {
    const { password, locale } = registerDto;
    // Normalisation défensive (le DTO normalise déjà via @Transform)
    const email = normalizeEmail(registerDto.email);
    assertNewPassword(password, email);

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    // Create user (P2002 = email déjà pris en cas de course entre deux
    // inscriptions simultanées : le findUnique ci-dessus ne suffit pas).
    // Le rôle n'est JAMAIS fixé ici : défaut USER (W0-01).
    let user: User;
    try {
      user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          locale: locale || 'fr',
          timezone: registerDto.timezone ?? DEFAULT_TIMEZONE,
          termsAcceptedAt: new Date(),
          termsVersion: CURRENT_TERMS_VERSION,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }

    // W2-04 : e-mail de vérification (non bloquant, n'échoue jamais).
    void this.issueEmailVerification(user).catch(() => undefined);

    return this.buildAuthResponse(user, context);
  }

  async login(loginDto: LoginDto, context: SessionContext = {}) {
    const { password } = loginDto;
    const email = normalizeEmail(loginDto.email);
    const ip = context.ip ?? 'unknown';
    await this.attempts.assertLoginAllowed(email, ip);

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { subscriptions: entitledSubscriptionsSelect() },
    });

    // Toujours exécuter un bcrypt.compare (hash factice si compte inconnu) :
    // temps de réponse identique, pas d'énumération des comptes.
    const isPasswordValid = await bcrypt.compare(
      password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );

    // Un invité n'a ni e-mail ni mot de passe : jamais authentifié par cette route.
    if (!user || user.isGuest || !user.passwordHash || !isPasswordValid) {
      await this.attempts.loginFailed(email, ip);
      throw new UnauthorizedException('Invalid credentials');
    }
    await this.attempts.loginSucceeded(email, ip);

    return this.buildAuthResponse(user, context);
  }

  // ---------------------------------------------------------------------------
  // Mode invité (« Essayer sans compte »)
  // ---------------------------------------------------------------------------

  /**
   * Crée un compte invité (`isGuest`, sans e-mail ni mot de passe) et ouvre sa session : même
   * paire de jetons que les comptes normaux (access token + refresh token rotatif). Le refresh
   * token d'un invité vit jusqu'à la purge (cf. `refreshTokenTtlMs`). Aucun e-mail n'est envoyé.
   */
  async createGuest(dto: CreateGuestDto = {}, context: SessionContext = {}) {
    const user = await this.prisma.user.create({
      data: {
        isGuest: true,
        email: null,
        passwordHash: null,
        locale: dto.locale || 'fr',
        timezone: dto.timezone ?? DEFAULT_TIMEZONE,
        lastActiveAt: new Date(),
      },
    });
    return this.buildAuthResponse(user, context);
  }

  /**
   * Convertit l'invité authentifié en compte : MÊME ligne `User` (animaux, carnet, rappels,
   * abonnements push restent rattachés), e-mail + mot de passe + consentement CGU enregistrés,
   * e-mail de vérification envoyé. Les jetons de l'invité sont révoqués (tokenVersion++, refresh
   * tokens) et une nouvelle paire est renvoyée. E-mail déjà pris : 409, sans fusion de comptes.
   */
  async upgradeGuest(
    userId: string,
    dto: UpgradeGuestDto,
    context: SessionContext = {},
  ) {
    const email = normalizeEmail(dto.email);
    assertNewPassword(dto.password, email);
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const conflict = () => new ConflictException('Email already registered');

    let user: User;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const locked = await lockUserRow(tx, userId);
        if (!locked) throw new UnauthorizedException();
        if (!locked.isGuest) {
          throw new ForbiddenException({
            statusCode: 403,
            code: 'NOT_A_GUEST',
            message: 'This account is already registered.',
          });
        }
        const taken = await tx.user.findUnique({
          where: { email },
          select: { id: true },
        });
        if (taken) throw conflict();

        const now = new Date();
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: now },
        });
        return tx.user.update({
          where: { id: userId },
          data: {
            email,
            passwordHash,
            isGuest: false,
            ...(dto.locale ? { locale: dto.locale } : {}),
            ...(dto.timezone ? { timezone: dto.timezone } : {}),
            termsAcceptedAt: now,
            termsVersion: CURRENT_TERMS_VERSION,
            emailVerifiedAt: null,
            lastActiveAt: now,
            // Invalide les access tokens de l'invité encore en circulation.
            tokenVersion: { increment: 1 },
          },
        });
      });
    } catch (error) {
      // Course avec une inscription simultanée sur la même adresse (index unique).
      if (isUniqueViolation(error)) throw conflict();
      throw error;
    }

    this.logger.log(`Invité converti en compte (userId=${user.id})`);
    void this.issueEmailVerification(user).catch(() => undefined);
    return this.buildAuthResponse(user, context);
  }

  /**
   * Met à jour `lastActiveAt` (au plus une écriture par `LAST_ACTIVE_TOUCH_INTERVAL_MS`), sans
   * attendre ni échouer : sert à la purge des invités inactifs.
   */
  private touchLastActive(userId: string, lastActiveAt?: Date | null): void {
    const now = Date.now();
    if (
      lastActiveAt &&
      now - lastActiveAt.getTime() < LAST_ACTIVE_TOUCH_INTERVAL_MS
    ) {
      return;
    }
    void this.prisma.user
      .updateMany({
        where: {
          id: userId,
          lastActiveAt: { lt: new Date(now - LAST_ACTIVE_TOUCH_INTERVAL_MS) },
        },
        data: { lastActiveAt: new Date(now) },
      })
      .catch(() => undefined);
  }

  /**
   * Recharge l'utilisateur à chaque requête authentifiée (JwtStrategy).
   * Retourne null si l'utilisateur n'existe plus, si le token a été émis avant le dernier
   * changement / reset de mot de passe (tokenVersion) OU si sa session a été déconnectée : un
   * appareil retiré de la liste perd l'accès tout de suite, sans attendre l'expiration du token.
   */
  async validateUser(userId: string, tokenVersion = 0, sessionId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        // Abonnements store non échus (W6-08) : premium calculé sans requête supplémentaire.
        subscriptions: entitledSubscriptionsSelect(),
        ...(sessionId
          ? {
              refreshTokens: {
                where: { familyId: sessionId, revokedAt: null },
                select: { id: true },
                take: 1,
              },
            }
          : {}),
      },
    });

    if (!user || user.tokenVersion !== tokenVersion) {
      return null;
    }
    if (sessionId && !(user.refreshTokens as { id: string }[]).length) {
      return null;
    }

    this.touchLastActive(user.id, user.lastActiveAt);
    return { ...toPublicUser(user), sessionId: sessionId ?? null };
  }

  /** Demande de récupération de mot de passe : crée un token et envoie l'email (ou log en dev) */
  async requestPasswordReset(rawEmail: string): Promise<{ message: string }> {
    const email = normalizeEmail(rawEmail);
    const user = await this.prisma.user.findUnique({
      where: { email },
    });
    // Plafond compté pour toute adresse, connue ou non. Au-delà, le dernier lien envoyé reste
    // valable : sinon un tiers pourrait l'annuler en boucle.
    const allowed = await this.attempts.takeResetMail(email);
    if (!allowed || !user || !user.email) {
      return { message: RESET_REQUESTED_MESSAGE };
    }
    const to = user.email;

    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

    await this.prisma.$transaction([
      // Un seul lien actif par compte + purge opportuniste des tokens expirés
      this.prisma.passwordResetToken.deleteMany({
        where: { OR: [{ userId: user.id }, { expiresAt: { lt: new Date() } }] },
      }),
      this.prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash: hashResetToken(token), expiresAt },
      }),
    ]);

    const resetLink = localizedUrl(
      `/reset-password?token=${token}`,
      user.locale,
    );

    // Envoi non bloquant : la réponse (et son temps) ne doit pas révéler
    // l'existence du compte ni l'état du serveur SMTP.
    void this.sendPasswordResetEmail(to, user.locale, resetLink);

    return { message: RESET_REQUESTED_MESSAGE };
  }

  /**
   * Réinitialisation du mot de passe avec le token reçu par email. Avoir ouvert le lien prouve que
   * l'adresse est bien la sienne : elle est confirmée au passage. (Un changement d'adresse
   * supprime les liens de réinitialisation : le lien vise toujours l'adresse actuelle.)
   */
  async resetPassword(
    token: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const invalid = () =>
      new BadRequestException({
        statusCode: 400,
        code: 'RESET_LINK_INVALID',
        message: 'Lien invalide ou expiré. Demandez un nouveau lien.',
      });

    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashResetToken(token) },
      include: { user: { select: { email: true } } },
    });
    if (!record || record.expiresAt < new Date()) {
      throw invalid();
    }
    assertNewPassword(newPassword, record.user?.email);

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

    const updated = await this.prisma.$transaction(async (tx) => {
      // Verrou User d'abord : sérialisé avec tout refresh concurrent de ce compte.
      const locked = await lockUserRow(tx, record.userId);
      if (!locked) throw invalid();
      // Consommation atomique : si deux requêtes utilisent le même token en
      // parallèle, une seule supprime la ligne et applique le changement.
      const consumed = await tx.passwordResetToken.deleteMany({
        where: { id: record.id, expiresAt: { gte: new Date() } },
      });
      if (consumed.count !== 1) {
        throw invalid();
      }
      // tokenVersion++ et révocation de TOUS les accès (sessions, flux calendrier, push).
      const user = await this.revokeEveryAccess(tx, record.userId, {
        passwordHash,
        ...(locked.emailVerifiedAt ? {} : { emailVerifiedAt: new Date() }),
      });
      await tx.passwordResetToken.deleteMany({
        where: { userId: record.userId },
      });
      await this.cancelPendingEmailChange(tx, record.userId);
      return user;
    });
    this.notifyPasswordChanged(updated);

    return { message: 'Mot de passe mis à jour. Vous pouvez vous connecter.' };
  }

  /**
   * Changement de mot de passe (utilisateur connecté). Révoque toutes les
   * sessions existantes (tokenVersion++) et renvoie un nouveau token pour la
   * session courante.
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    context: SessionContext = {},
  ): Promise<{ message: string } & TokenPair> {
    const user = await this.passwords.verify(userId, currentPassword);
    assertNewPassword(newPassword, user.email);
    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await lockUserRow(tx, userId);
      // Mot de passe modifié entre la vérification bcrypt et le verrou (requête concurrente) :
      // le mot de passe « actuel » vérifié n'est plus le bon.
      if (!locked || locked.passwordHash !== user.passwordHash) {
        throw invalidPassword();
      }
      await this.cancelPendingEmailChange(tx, userId);
      return this.revokeEveryAccess(tx, userId, { passwordHash });
    });
    this.notifyPasswordChanged(updated);
    return {
      message: 'Mot de passe mis à jour.',
      ...(await this.issueTokenPair(updated, context)),
    };
  }

  /** Un nouveau mot de passe annule un changement d'adresse en attente (compte peut-être volé). */
  private async cancelPendingEmailChange(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    const now = new Date();
    await tx.emailChangeToken.updateMany({
      where: { userId, expiresAt: { gt: now } },
      data: { expiresAt: now },
    });
  }

  /** Avis de sécurité, sans attendre : un échec d'envoi ne défait pas le changement. */
  private notifyPasswordChanged(
    user: Pick<User, 'email' | 'locale' | 'timezone'>,
  ): void {
    if (!user.email) return;
    void this.mailService
      .sendPasswordChanged(user.email, user.locale, new Date(), user.timezone)
      .catch(() => undefined);
  }

  /**
   * Révoque tous les accès d'un compte, dans la transaction `tx` qui DOIT détenir le verrou User
   * (`lockUserRow`) : tokenVersion++ (access tokens), refresh tokens, lien du flux calendrier
   * et abonnements push, Web Push et natifs (accès persistants qui survivaient à un reset /
   * logout-all).
   */
  private async revokeEveryAccess(
    tx: Prisma.TransactionClient,
    userId: string,
    data: Prisma.UserUpdateInput = {},
  ): Promise<User> {
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.pushSubscription.deleteMany({ where: { userId } });
    // W6-07 : jetons de push natif (installations de l'app) — même logique que le Web Push.
    await tx.deviceToken.deleteMany({ where: { userId } });
    return tx.user.update({
      where: { id: userId },
      data: { ...data, tokenVersion: { increment: 1 }, calendarToken: null },
    });
  }

  // ---------------------------------------------------------------------------
  // W1-01 — refresh tokens rotatifs
  // ---------------------------------------------------------------------------

  /**
   * Émet un access token + un refresh token. `familyId` absent = nouvelle session
   * (nouvelle famille de rotation).
   */
  private async issueTokenPair(
    user: Pick<User, 'id' | 'email' | 'tokenVersion' | 'isGuest'>,
    context: SessionContext,
    familyId: string = crypto.randomUUID(),
  ): Promise<TokenPair> {
    const refreshToken = generateOpaqueToken();
    const now = Date.now();
    await this.prisma.$transaction([
      // Purge opportuniste des refresh tokens expirés du compte
      this.prisma.refreshToken.deleteMany({
        where: { userId: user.id, expiresAt: { lt: new Date(now) } },
      }),
      this.prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: hashOpaqueToken(refreshToken),
          familyId,
          expiresAt: new Date(now + refreshTokenTtlMs(user.isGuest)),
          userAgent: this.truncateUserAgent(context.userAgent),
          // Un jeton émis avec une version déjà périmée (logout-all concurrent) est refusé au refresh.
          tokenVersion: user.tokenVersion,
        },
      }),
    ]);
    return { accessToken: this.signAccessToken(user, familyId), refreshToken };
  }

  /**
   * Rotation : le refresh token présenté est consommé et remplacé. Présenter un
   * token déjà roté (vol probable) révoque toute la famille (toutes les rotations
   * de cette session).
   *
   * Une exception : la réponse de la rotation s'est perdue. L'appareil ne connaît alors que l'ancien
   * token, et le révoquer fermait sa session ; pour un invité, qui n'a pas d'autre accès, l'animal
   * était perdu. On reconnaît ce cas à ce que le successeur n'a JAMAIS servi (ni rotation, ni
   * révocation), dans un délai court pour un compte (`REFRESH_REPLAY_GRACE_MS`). Le successeur
   * perdu est alors remplacé, jamais laissé valable à côté du nouveau : deux porteurs d'un même
   * token volé finissent toujours par se croiser, et la famille entière tombe.
   *
   * Toute la décision est prise SOUS le verrou de la ligne User (`lockUserRow`) : une rotation
   * ne peut pas s'intercaler dans une révocation (logout, logout-all, changement / reset du mot
   * de passe). Un jeton dont la `tokenVersion` diffère de celle du compte est refusé (défense en
   * profondeur) et sa famille révoquée.
   */
  async refresh(
    rawRefreshToken: string,
    context: SessionContext = {},
  ): Promise<TokenPair> {
    const invalid = () => new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    const tokenHash = hashOpaqueToken(rawRefreshToken);
    const owner = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { userId: true },
    });
    if (!owner) throw invalid();

    const newToken = generateOpaqueToken();
    const newId = crypto.randomUUID();
    const outcome = await this.prisma.$transaction(
      async (tx): Promise<RefreshOutcome> => {
        const user = await lockUserRow(tx, owner.userId);
        if (!user) return { status: 'invalid' };
        // Relu sous le verrou : une rotation ou une révocation a pu aboutir pendant l'attente.
        const record = await tx.refreshToken.findUnique({
          where: { tokenHash },
        });
        if (!record) return { status: 'invalid' };
        const now = new Date();
        const revokeFamily = async (
          reason: string,
        ): Promise<RefreshOutcome> => {
          const res = await tx.refreshToken.updateMany({
            where: { familyId: record.familyId, revokedAt: null },
            data: { revokedAt: now },
          });
          return { status: 'revoked', reason, count: res.count };
        };

        const lost = record.replacedById
          ? await this.unusedSuccessor(tx, record, user.isGuest, now)
          : null;
        if (record.replacedById && !lost) {
          return revokeFamily('réutilisation détectée');
        }
        if (
          (record.revokedAt && !lost) ||
          record.expiresAt.getTime() <= now.getTime()
        ) {
          return { status: 'invalid' };
        }
        if (
          record.tokenVersion !== null &&
          record.tokenVersion !== user.tokenVersion
        ) {
          return revokeFamily('version de jeton périmée');
        }

        const consumed = lost ?? record;
        const claimed = await tx.refreshToken.updateMany({
          where: { id: consumed.id, revokedAt: null, replacedById: null },
          data: { revokedAt: now, replacedById: newId },
        });
        if (claimed.count !== 1) return { status: 'invalid' };
        // Le token présenté pointe vers le nouveau : si cette réponse se perd aussi, l'appareil
        // peut encore réessayer. `revokedAt` ne bouge pas : le délai court depuis la 1re rotation.
        if (lost) {
          await tx.refreshToken.update({
            where: { id: record.id },
            data: { replacedById: newId },
          });
        }
        await tx.refreshToken.create({
          data: {
            id: newId,
            userId: user.id,
            tokenHash: hashOpaqueToken(newToken),
            familyId: record.familyId,
            expiresAt: new Date(
              now.getTime() + refreshTokenTtlMs(user.isGuest),
            ),
            userAgent: this.truncateUserAgent(context.userAgent),
            tokenVersion: user.tokenVersion,
          },
        });
        return { status: 'ok', user, familyId: record.familyId };
      },
    );

    if (outcome.status === 'revoked') {
      this.logger.warn(
        `[REFRESH] Famille de session révoquée (${outcome.reason}) : ${outcome.count} token(s).`,
      );
    }
    if (outcome.status !== 'ok') throw invalid();

    this.purgeExpiredRefreshTokens(owner.userId);
    this.touchLastActive(owner.userId);
    return {
      accessToken: this.signAccessToken(outcome.user, outcome.familyId),
      refreshToken: newToken,
    };
  }

  /** Successeur d'un token consommé, s'il n'a jamais servi et que le délai le permet ; sinon null. */
  private async unusedSuccessor(
    tx: Prisma.TransactionClient,
    record: { replacedById: string | null; revokedAt: Date | null },
    isGuest: boolean,
    now: Date,
  ): Promise<{ id: string } | null> {
    if (!record.replacedById || !record.revokedAt) return null;
    const age = now.getTime() - record.revokedAt.getTime();
    if (!isGuest && age > REFRESH_REPLAY_GRACE_MS) return null;
    return tx.refreshToken.findFirst({
      where: { id: record.replacedById, revokedAt: null, replacedById: null },
      select: { id: true },
    });
  }

  /**
   * Purge best effort des refresh tokens expirés du compte (la table grossissait sans limite :
   * une ligne par rotation). Lancée sans attendre : hors du chemin critique du refresh, et un
   * échec est sans conséquence. La purge globale (tous comptes, jetons révoqués) relève de
   * MaintenanceService (W2-08).
   */
  private purgeExpiredRefreshTokens(userId: string): void {
    void this.prisma.refreshToken
      .deleteMany({ where: { userId, expiresAt: { lt: new Date() } } })
      .catch(() => undefined);
  }

  /**
   * Révoque la session (famille) du refresh token présenté. Idempotent, ne révèle rien.
   * `endpoint` (facultatif) : abonnement push de cet appareil, supprimé s'il appartient au compte.
   * `deviceToken` (facultatif, W6-07) : jeton de push natif de l'app, idem.
   */
  async logout(
    rawRefreshToken: string,
    endpoint?: string,
    deviceToken?: string,
  ): Promise<{ message: string }> {
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashOpaqueToken(rawRefreshToken) },
      select: { familyId: true, userId: true },
    });
    if (record) {
      await this.prisma.$transaction(async (tx) => {
        await lockUserRow(tx, record.userId);
        await tx.refreshToken.updateMany({
          where: { familyId: record.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        if (endpoint) {
          await tx.pushSubscription.deleteMany({
            where: { userId: record.userId, endpoint },
          });
        }
        if (deviceToken) {
          await tx.deviceToken.deleteMany({
            where: { userId: record.userId, token: deviceToken },
          });
        }
      });
    }
    return { message: 'Déconnecté.' };
  }

  /**
   * « Se déconnecter de tous les appareils » : tokenVersion++, refresh tokens révoqués, lien du
   * flux calendrier désactivé et abonnements push supprimés.
   */
  async logoutAll(userId: string): Promise<{ message: string }> {
    await this.prisma.$transaction(async (tx) => {
      if (!(await lockUserRow(tx, userId))) return;
      await this.revokeEveryAccess(tx, userId);
    });
    return { message: 'Toutes les sessions ont été déconnectées.' };
  }

  private truncateUserAgent(ua?: string | null): string | null {
    const value = typeof ua === 'string' ? ua.trim() : '';
    return value ? value.slice(0, 255) : null;
  }

  // ---------------------------------------------------------------------------
  // W2-04 — vérification d'e-mail
  // ---------------------------------------------------------------------------

  /**
   * Crée un lien de vérification (24 h, haché) dans `tx`, qui doit détenir le verrou User.
   *
   * Un seul lien VALIDE par compte : les précédents sont invalidés (`expiresAt` = maintenant) mais
   * conservés jusqu'à 24 h, comme journal des envois (plafond par fenêtre glissante, constat 8).
   */
  private async createEmailVerificationToken(
    tx: Prisma.TransactionClient,
    userId: string,
    now: Date,
  ): Promise<string> {
    const token = generateOpaqueToken();
    await tx.emailVerificationToken.updateMany({
      where: { userId, expiresAt: { gt: now } },
      data: { expiresAt: now },
    });
    // Purge opportuniste (tous comptes) des lignes sorties de la fenêtre d'envoi (donc expirées).
    await tx.emailVerificationToken.deleteMany({
      where: {
        createdAt: {
          lt: new Date(now.getTime() - EMAIL_VERIFICATION_SEND_WINDOW_MS),
        },
      },
    });
    await tx.emailVerificationToken.create({
      data: {
        userId,
        tokenHash: hashOpaqueToken(token),
        expiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
        createdAt: now,
      },
    });
    return token;
  }

  /** Crée un token de vérification (24 h, haché) et envoie l'e-mail (inscription). */
  private async issueEmailVerification(
    user: Pick<User, 'id' | 'email' | 'locale'>,
  ): Promise<void> {
    if (!user.email) return; // invité : aucune adresse à vérifier
    const token = await this.prisma.$transaction(async (tx) =>
      // Compte supprimé entre-temps : rien à envoyer.
      (await lockUserRow(tx, user.id))
        ? this.createEmailVerificationToken(tx, user.id, new Date())
        : null,
    );
    if (token) await this.sendVerificationLink(user, token);
  }

  private async sendVerificationLink(
    user: Pick<User, 'email' | 'locale'>,
    token: string,
  ): Promise<void> {
    if (!user.email) return;
    const link = localizedUrl(`/verifier-email?token=${token}`, user.locale);
    try {
      const res = await this.mailService.sendEmailVerification(
        user.email,
        user.locale,
        link,
      );
      if (!res.sent) {
        this.logger.error(
          "[EMAIL_VERIFICATION] Échec d'envoi de l'e-mail de vérification.",
        );
      }
    } catch {
      this.logger.error(
        "[EMAIL_VERIFICATION] Échec d'envoi de l'e-mail de vérification.",
      );
    }
  }

  /**
   * Marque l'adresse comme vérifiée. Le lien utilisé est expiré, pas supprimé : les messageries
   * l'ouvrent souvent avant la personne, qui lisait alors « lien invalide » alors que son adresse
   * venait d'être confirmée. Un lien expiré dont le compte est vérifié répond donc « déjà fait ».
   */
  async verifyEmail(token: string): Promise<{
    message: string;
    emailVerified: true;
    alreadyVerified: boolean;
  }> {
    const invalid = () =>
      new BadRequestException({
        statusCode: 400,
        code: 'VERIFICATION_LINK_INVALID',
        message:
          'Lien de vérification invalide ou expiré. Demandez un nouveau lien.',
      });
    const tokenHash = hashOpaqueToken(token);
    const found = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
      select: { userId: true },
    });
    if (!found) throw invalid();
    const alreadyVerified = await this.prisma.$transaction(async (tx) => {
      const user = await lockUserRow(tx, found.userId);
      const record = await tx.emailVerificationToken.findUnique({
        where: { tokenHash },
      });
      if (!user || !record) throw invalid();
      if (user.emailVerifiedAt) return true;
      const now = new Date();
      if (record.expiresAt.getTime() <= now.getTime()) throw invalid();
      await tx.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: now },
      });
      await tx.emailVerificationToken.updateMany({
        where: { userId: user.id, expiresAt: { gt: now } },
        data: { expiresAt: now },
      });
      return false;
    });
    return {
      message: 'Adresse e-mail vérifiée.',
      emailVerified: true,
      alreadyVerified,
    };
  }

  /**
   * Renvoi du lien (utilisateur connecté) : au plus un envoi par minute ET
   * `EMAIL_VERIFICATION_MAX_SENDS` envois par 24 h glissantes et par compte (inscription comprise).
   * Contrôle et écriture dans une même transaction, sous le verrou de la ligne User : deux
   * requêtes simultanées ne peuvent pas dépasser le plafond.
   */
  async resendEmailVerification(
    userId: string,
  ): Promise<{ message: string; alreadyVerified: boolean }> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const user = await lockUserRow(tx, userId);
      if (!user) throw new UnauthorizedException();
      if (user.isGuest || !user.email) {
        throw new GuestAccountException('email_verification');
      }
      if (user.emailVerifiedAt) return { alreadyVerified: true as const };

      const now = new Date();
      const sends = await tx.emailVerificationToken.findMany({
        where: {
          userId,
          createdAt: {
            gt: new Date(now.getTime() - EMAIL_VERIFICATION_SEND_WINDOW_MS),
          },
        },
        select: { createdAt: true },
        orderBy: { createdAt: 'asc' },
      });
      const last = sends[sends.length - 1];
      if (
        last &&
        last.createdAt.getTime() + EMAIL_VERIFICATION_RESEND_COOLDOWN_MS >
          now.getTime()
      ) {
        throw tooManyVerificationEmails(
          'Un e-mail de vérification vient d’être envoyé. Réessayez dans un instant.',
          last.createdAt.getTime() +
            EMAIL_VERIFICATION_RESEND_COOLDOWN_MS -
            now.getTime(),
        );
      }
      if (sends.length >= EMAIL_VERIFICATION_MAX_SENDS) {
        // Le plus ancien envoi « compté » sort de la fenêtre de 24 h à cette échéance.
        const oldestCounted =
          sends[sends.length - EMAIL_VERIFICATION_MAX_SENDS];
        throw tooManyVerificationEmails(
          'Trop d’e-mails de vérification envoyés pour ce compte. Réessayez plus tard.',
          oldestCounted.createdAt.getTime() +
            EMAIL_VERIFICATION_SEND_WINDOW_MS -
            now.getTime(),
        );
      }
      const token = await this.createEmailVerificationToken(tx, userId, now);
      return { alreadyVerified: false as const, user, token };
    });

    if (outcome.alreadyVerified) {
      return {
        message: 'Adresse e-mail déjà vérifiée.',
        alreadyVerified: true,
      };
    }
    await this.sendVerificationLink(outcome.user, outcome.token);
    return {
      message: 'E-mail de vérification envoyé.',
      alreadyVerified: false,
    };
  }

  private signAccessToken(
    user: Pick<User, 'id' | 'email' | 'tokenVersion'>,
    sessionId: string,
  ): string {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      tokenVersion: user.tokenVersion,
      sid: sessionId,
    };
    return this.jwtService.sign(payload);
  }

  private async buildAuthResponse(
    user: User & {
      subscriptions?: { status: string; currentPeriodEnd: Date | null }[];
    },
    context: SessionContext,
  ) {
    return {
      ...(await this.issueTokenPair(user, context)),
      user: toPublicUser(user),
    };
  }

  /**
   * N'échoue jamais : MailService journalise les erreurs sans le contenu du message, et ne
   * journalise le message simulé (MAIL_HOST absent) qu'au niveau debug hors production.
   */
  private async sendPasswordResetEmail(
    to: string,
    locale: string,
    resetLink: string,
  ): Promise<void> {
    try {
      const res = await this.mailService.sendPasswordReset(
        to,
        locale,
        resetLink,
      );
      if (!res.sent) {
        this.logger.error(
          "[PASSWORD_RESET] Échec d'envoi de l'email de réinitialisation.",
        );
      }
    } catch {
      this.logger.error(
        "[PASSWORD_RESET] Échec d'envoi de l'email de réinitialisation.",
      );
    }
  }
}

/** Utilisateur authentifié tel que posé sur `req.user` par la stratégie JWT. */
export type AuthenticatedUser = NonNullable<
  Awaited<ReturnType<AuthService['validateUser']>>
>;
