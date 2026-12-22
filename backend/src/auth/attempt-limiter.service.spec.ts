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

  it('10 échecs depuis une adresse la bloquent, sans bloquer le titulaire ailleurs', async () => {
    for (let i = 0; i < 10; i++) await limiter.loginFailed(EMAIL, 'attaquant');
    await expect(
      limiter.assertLoginAllowed(EMAIL, 'attaquant'),
    ).rejects.toMatchObject({
      response: { code: 'TOO_MANY_ATTEMPTS', retryAfter: expect.any(Number) },
    });
    expect(await statusOf(limiter.assertLoginAllowed(EMAIL, 'maison'))).toBe(
      200,
    );
  });

  it('changer d’adresse IP ne donne pas d’essais sans fin : 100 échecs par heure et par compte', async () => {
    for (let i = 0; i < 100; i++) await limiter.loginFailed(EMAIL, `ip-${i}`);
    expect(await statusOf(limiter.assertLoginAllowed(EMAIL, 'ip-999'))).toBe(
      429,
    );
    expect(
      await statusOf(limiter.assertLoginAllowed('autre@example.com', 'ip-1')),
    ).toBe(200);
  });

  it('une connexion réussie remet le compteur de l’appareil à zéro', async () => {
    for (let i = 0; i < 9; i++) await limiter.loginFailed(EMAIL, 'maison');
    await limiter.loginSucceeded(EMAIL, 'maison');
    for (let i = 0; i < 9; i++) await limiter.loginFailed(EMAIL, 'maison');
    expect(await statusOf(limiter.assertLoginAllowed(EMAIL, 'maison'))).toBe(
      200,
    );
  });

  it('mot de passe redemandé : 10 échecs par compte, quelle que soit l’adresse', async () => {
    for (let i = 0; i < 10; i++) await limiter.passwordCheckFailed('u1');
    expect(await statusOf(limiter.assertPasswordCheckAllowed('u1'))).toBe(429);
    expect(await statusOf(limiter.assertPasswordCheckAllowed('u2'))).toBe(200);
  });

  it('5 e-mails de réinitialisation par heure et par adresse', async () => {
    const taken: boolean[] = [];
    for (let i = 0; i < 6; i++) taken.push(await limiter.takeResetMail(EMAIL));
    expect(taken).toEqual([true, true, true, true, true, false]);
  });
});
