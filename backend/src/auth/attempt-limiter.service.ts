import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';

const MINUTE = 60;

/** Code stable de la 429 « trop d'essais » (traduit par le client). */
export const TOO_MANY_ATTEMPTS_CODE = 'TOO_MANY_ATTEMPTS';

function tooManyAttempts(retryAfterMs: number): HttpException {
  return new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      code: TOO_MANY_ATTEMPTS_CODE,
      message: 'Too many attempts. Try again later.',
      retryAfter: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

/**
 * Essais de mot de passe comptés PAR COMPTE, en plus des limites par IP : changer d'adresse ne
 * donne plus de nouveaux essais. En mémoire, comme le reste des limites : l'API tourne sur une
 * seule instance (docs/DEPLOY.md).
 *
 * - Connexion : 10 échecs / 15 min pour un couple compte + adresse, 100 / h pour le compte entier.
 *   Le premier plafond arrête un attaquant sans bloquer le titulaire, qui vient d'ailleurs ; le
 *   second borne une attaque répartie.
 * - Actions qui redemandent le mot de passe (changement, suppression, nouvelle adresse) :
 *   10 échecs / 15 min par compte.
 * - Lien de réinitialisation : 5 e-mails / h par adresse.
 * Les clés sont comptées que le compte existe ou non : la réponse ne révèle rien.
 */
@Injectable()
export class AttemptLimiterService {
  private readonly loginPair = new RateLimiterMemory({
    keyPrefix: 'login-pair',
    points: 10,
    duration: 15 * MINUTE,
  });
  private readonly loginAccount = new RateLimiterMemory({
    keyPrefix: 'login-account',
    points: 100,
    duration: 60 * MINUTE,
  });
  private readonly passwordCheck = new RateLimiterMemory({
    keyPrefix: 'password-check',
    points: 10,
    duration: 15 * MINUTE,
  });
  private readonly resetMail = new RateLimiterMemory({
    keyPrefix: 'reset-mail',
    points: 5,
    duration: 60 * MINUTE,
  });

  /** 429 si le compte a épuisé ses essais ; à appeler AVANT la vérification du mot de passe. */
  async assertLoginAllowed(email: string, ip: string): Promise<void> {
    await this.assertNotExhausted(this.loginPair, `${email}|${ip}`);
    await this.assertNotExhausted(this.loginAccount, email);
  }

  async loginFailed(email: string, ip: string): Promise<void> {
    await this.count(this.loginPair, `${email}|${ip}`);
    await this.count(this.loginAccount, email);
  }

  async loginSucceeded(email: string, ip: string): Promise<void> {
    await this.loginPair.delete(`${email}|${ip}`);
  }

  async assertPasswordCheckAllowed(userId: string): Promise<void> {
    await this.assertNotExhausted(this.passwordCheck, userId);
  }

  async passwordCheckFailed(userId: string): Promise<void> {
    await this.count(this.passwordCheck, userId);
  }

  async passwordCheckSucceeded(userId: string): Promise<void> {
    await this.passwordCheck.delete(userId);
  }

  /** Faux au-delà du plafond d'e-mails : la demande est alors ignorée en silence. */
  async takeResetMail(email: string): Promise<boolean> {
    return (await this.count(this.resetMail, email)) === null;
  }

  private async assertNotExhausted(
    limiter: RateLimiterMemory,
    key: string,
  ): Promise<void> {
    const state = await limiter.get(key);
    if (state && state.consumedPoints >= limiter.points) {
      throw tooManyAttempts(state.msBeforeNext);
    }
  }

  /** Compte un essai ; renvoie l'état du compteur s'il est dépassé, sinon `null`. */
  private async count(
    limiter: RateLimiterMemory,
    key: string,
  ): Promise<RateLimiterRes | null> {
    try {
      await limiter.consume(key);
      return null;
    } catch (rejection) {
      if (rejection instanceof RateLimiterRes) return rejection;
      throw rejection;
    }
  }
}
