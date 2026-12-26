import {
  Injectable,
  CanActivate,
  ExecutionContext,
  Logger,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import {
  RateLimiterRedis,
  RateLimiterMemory,
  RateLimiterRes,
} from 'rate-limiter-flexible';
import Redis from 'ioredis';
import { Request, Response } from 'express';
import { clientRateLimitKey } from '../http/client-ip';

/** Same consume result shape for Redis and Memory limiters */
interface RateLimitResult {
  consumedPoints: number;
  remainingPoints: number;
  msBeforeNext: number;
}

/**
 * Rate limiter using Redis for distributed rate limiting (only when REDIS_ENABLED=true)
 */
class RedisRateLimiter {
  private limiter: RateLimiterRedis;

  constructor(keyPrefix: string, points: number, duration: number) {
    const redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379', 10),
      password: process.env.REDIS_PASSWORD,
      db: parseInt(process.env.REDIS_DB || '0', 10),
    });

    this.limiter = new RateLimiterRedis({
      storeClient: redis,
      keyPrefix,
      points,
      duration,
    });
  }

  async consume(ip: string, points = 1): Promise<RateLimitResult> {
    return this.limiter.consume(ip, points);
  }

  /** Rend un point pris pour une action qui n'a pas abouti. */
  async reward(ip: string): Promise<RateLimitResult> {
    return this.limiter.reward(ip, 1);
  }
}

/**
 * In-memory rate limiter (used when REDIS_ENABLED is not true)
 */
class MemoryRateLimiter {
  private limiter: RateLimiterMemory;

  constructor(keyPrefix: string, points: number, duration: number) {
    this.limiter = new RateLimiterMemory({
      keyPrefix,
      points,
      duration,
    });
  }

  async consume(ip: string, points = 1): Promise<RateLimitResult> {
    return this.limiter.consume(ip, points);
  }

  /** Rend un point pris pour une action qui n'a pas abouti. */
  async reward(ip: string): Promise<RateLimitResult> {
    return this.limiter.reward(ip, 1);
  }
}

/** Limiteur à clé libre (IP, animal…) : Redis si REDIS_ENABLED=true, sinon en mémoire. */
export function createRateLimiter(
  name: string,
  points: number,
  duration: number,
): Pick<MemoryRateLimiter, 'consume' | 'reward'> {
  const keyPrefix = `rate-limit:${name}:${points}:${duration}`;
  return process.env.REDIS_ENABLED === 'true'
    ? new RedisRateLimiter(keyPrefix, points, duration)
    : new MemoryRateLimiter(keyPrefix, points, duration);
}

/**
 * Base rate limiting guard with IP-based tracking.
 * Uses Redis when REDIS_ENABLED=true, otherwise in-memory (no Redis connection).
 */
abstract class BaseRateLimitGuard implements CanActivate {
  private readonly logger = new Logger('RateLimitGuard');
  private readonly rateLimiter: ReturnType<typeof createRateLimiter>;

  /**
   * @param name Identifiant du guard : sert de préfixe de clé. Deux guards de limites
   *             différentes (ex. 10/min et 100/min) ne doivent JAMAIS partager le même
   *             compteur (collision de clés dans Redis), d'où un préfixe par guard.
   */
  protected constructor(
    name: string,
    protected readonly points: number,
    protected readonly duration: number,
  ) {
    this.rateLimiter = createRateLimiter(name, points, duration);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();

    const ip = clientRateLimitKey(request);

    try {
      // Consume rate limit tokens
      const result = await this.rateLimiter.consume(ip);

      // Add rate limit headers
      response.setHeader('X-RateLimit-Limit', String(this.points));
      response.setHeader(
        'X-RateLimit-Remaining',
        String(result.remainingPoints),
      );
      response.setHeader(
        'X-RateLimit-Reset',
        Math.ceil((Date.now() + result.msBeforeNext) / 1000).toString(),
      );

      return true;
    } catch (error) {
      // Dépassement de limite : renvoyer une vraie 429 avec Retry-After
      // (au lieu de laisser l'erreur brute du limiter remonter en 500).
      const msBeforeNext =
        error instanceof RateLimiterRes
          ? error.msBeforeNext
          : this.duration * 1000;
      const retryAfter = Math.max(1, Math.ceil(msBeforeNext / 1000));

      this.logger.warn(
        `Rate limit exceeded for IP ${ip} (${this.points}/${this.duration}s) — Retry-After: ${retryAfter}s`,
      );

      response.setHeader('Retry-After', String(retryAfter));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Trop de requêtes. Veuillez réessayer plus tard.',
          retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Rend le point pris par une requête qui n'a rien produit. */
  async refund(request: Request): Promise<void> {
    await this.rateLimiter
      .reward(clientRateLimitKey(request))
      .catch(() => undefined);
  }
}

/**
 * Rate limiting par défaut : 100 requêtes / 60 s par IP.
 */
@Injectable()
export class RateLimitGuard extends BaseRateLimitGuard {
  constructor() {
    super('default', 100, 60);
  }
}

/**
 * Catalogue des espèces (`/species/*`) : 300 requêtes / 60 s par IP. Une fiche lit sa
 * description, ses noms, ses médias, son statut UICN… (une dizaine de requêtes) : la limite
 * par défaut (100) bloquait la consultation de quelques fiches par minute derrière une IP
 * partagée.
 */
@Injectable()
export class CatalogRateLimitGuard extends BaseRateLimitGuard {
  constructor() {
    super('catalog', 300, 60);
  }
}

/**
 * Rate limiting strict pour les routes sensibles (auth : login, register, forgot-password) :
 * 10 requêtes / 60 s par IP.
 */
@Injectable()
export class AuthRateLimitGuard extends BaseRateLimitGuard {
  constructor() {
    super('auth', 10, 60);
  }
}

/**
 * Créations de comptes invités autorisées par IP et par heure (POST /auth/guest). Une adresse de
 * réseau mobile (CGNAT) ou d'un lieu public est partagée par de vrais visiteurs : 5 en bloquait.
 */
export const GUEST_CREATION_LIMIT = 30;
export const GUEST_CREATION_WINDOW_SECONDS = 60 * 60;

/**
 * Création de comptes invités (POST /auth/guest) : 30 par heure et par IP. Route anonyme qui
 * écrit en base : la limite empêche la création massive de comptes. Pas de captcha côté client
 * aujourd'hui ; une session invité existante est réutilisée par l'app (aucune création à
 * chaque lancement), et les invités inactifs sont purgés (GUEST_RETENTION_DAYS).
 */
@Injectable()
export class GuestCreationRateLimitGuard extends BaseRateLimitGuard {
  constructor() {
    super('guest', GUEST_CREATION_LIMIT, GUEST_CREATION_WINDOW_SECONDS);
  }
}

/** Messages « J'ai vu cet animal » acceptés par visiteur et par heure. */
export const SIGHTING_LIMIT_PER_VISITOR = 5;
export const SIGHTING_WINDOW_SECONDS = 60 * 60;

/** Et par jour : une seule personne ne doit pas pouvoir épuiser la limite d'un animal. */
export const SIGHTING_DAILY_LIMIT_PER_VISITOR = 10;

class SightingDailyRateLimitGuard extends BaseRateLimitGuard {
  constructor() {
    super('sighting-day', SIGHTING_DAILY_LIMIT_PER_VISITOR, 24 * 60 * 60);
  }
}

/** Route anonyme qui envoie un e-mail au propriétaire d'un animal perdu : volontairement étroite. */
@Injectable()
export class SightingRateLimitGuard extends BaseRateLimitGuard {
  private readonly daily = new SightingDailyRateLimitGuard();

  constructor() {
    super('sighting', SIGHTING_LIMIT_PER_VISITOR, SIGHTING_WINDOW_SECONDS);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    await this.daily.canActivate(context);
    // Panne d'envoi ou formulaire refusé : rien n'est parti, l'essai ne compte pas.
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    response.once('finish', () => {
      if (response.statusCode !== 400 && response.statusCode !== 503) return;
      void this.refund(request);
      void this.daily.refund(request);
    });
    return true;
  }
}

/**
 * Page de la personne qui garde (`/public/care-shares/*`) : 60 requêtes / 60 s par IP. Le jeton de
 * 256 bits ne se devine pas ; la limite borne le travail demandé sans compte.
 */
@Injectable()
export class CareShareRateLimitGuard extends BaseRateLimitGuard {
  constructor() {
    super('care-share', 60, 60);
  }
}

/** OCR borné par IP en plus de la limite de traitements simultanés du service. */
@Injectable()
export class VaccineLabelRateLimitGuard extends BaseRateLimitGuard {
  constructor() {
    super('vaccine-label', 8, 60);
  }
}
