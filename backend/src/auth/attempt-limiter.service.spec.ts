import { HttpException } from '@nestjs/common';
import { AttemptLimiterService } from './attempt-limiter.service';

const EMAIL = 'marie@example.com';

async function statusOf(run: Promise<unknown>): Promise<number> {
  try {
    await run;
    return 200;
  } catch (error) {
    return (error as HttpException).getStatus();
  }
}

describe('AttemptLimiterService', () => {
  let limiter: AttemptLimiterService;
  beforeEach(() => {
    limiter = new AttemptLimiterService();
  });

  it('10 essais depuis une adresse la bloquent, sans bloquer le titulaire ailleurs', async () => {
    for (let i = 0; i < 10; i++) await limiter.takeLogin(EMAIL, 'attaquant');
    await expect(limiter.takeLogin(EMAIL, 'attaquant')).rejects.toMatchObject({
      response: { code: 'TOO_MANY_ATTEMPTS', retryAfter: expect.any(Number) },
    });
    expect(await statusOf(limiter.takeLogin(EMAIL, 'maison'))).toBe(200);
  });

  it('changer d’adresse IP ne donne pas d’essais sans fin : 100 par heure et par compte', async () => {
    for (let i = 0; i < 100; i++) await limiter.takeLogin(EMAIL, `ip-${i}`);
    expect(await statusOf(limiter.takeLogin(EMAIL, 'ip-999'))).toBe(429);
    expect(await statusOf(limiter.takeLogin('autre@example.com', 'ip-1'))).toBe(
      200,
    );
  });

  it('une connexion réussie remet le compteur de l’appareil à zéro et rend l’essai du compte', async () => {
    for (let i = 0; i < 9; i++) await limiter.takeLogin(EMAIL, 'maison');
    await limiter.takeLogin(EMAIL, 'maison');
    await limiter.loginSucceeded(EMAIL, 'maison');
    for (let i = 0; i < 10; i++) {
      expect(await statusOf(limiter.takeLogin(EMAIL, 'maison'))).toBe(200);
    }
    // Se connecter souvent n'use pas le plafond horaire du compte.
    for (let i = 0; i < 150; i++) {
      await limiter.takeLogin('fidele@example.com', 'maison');
      await limiter.loginSucceeded('fidele@example.com', 'maison');
    }
    expect(
      await statusOf(limiter.takeLogin('fidele@example.com', 'maison')),
    ).toBe(200);
  });

  it('mot de passe redemandé : 10 essais par compte, quelle que soit l’adresse', async () => {
    for (let i = 0; i < 10; i++) await limiter.takePasswordCheck('u1');
    expect(await statusOf(limiter.takePasswordCheck('u1'))).toBe(429);
    expect(await statusOf(limiter.takePasswordCheck('u2'))).toBe(200);
  });

  it('5 e-mails de réinitialisation par heure et par adresse', async () => {
    const taken: boolean[] = [];
    for (let i = 0; i < 6; i++) taken.push(await limiter.takeResetMail(EMAIL));
    expect(taken).toEqual([true, true, true, true, true, false]);
  });
});
