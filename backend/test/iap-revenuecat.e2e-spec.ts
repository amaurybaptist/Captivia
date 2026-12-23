import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import * as request from 'supertest';
import { ErrorBody, bodyOf, httpServer } from './utils/http';
import { AppModule } from '../src/app.module';
import { CacheModule } from '../src/cache/cache.module';
import { TestCacheModule } from './test-cache.module';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';

/** W6-08 — Webhook RevenueCat (achats intégrés App Store / Google Play). */
/** Réponse (partielle) de `GET /users/me/subscription` consultée par ces tests. */
interface SubscriptionStatus {
  premium: boolean;
  status?: string;
  manageUrl?: string | null;
}
/** Réponse du webhook RevenueCat. */
interface WebhookOutcome {
  outcome: string;
}

describe('IAP RevenueCat webhook (W6-08)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwt: JwtService;
  const stamp = Date.now();
  const SECRET = 'rc-webhook-secret-test-0123456789abcdef';
  const previousSecret = process.env.REVENUECAT_WEBHOOK_SECRET;
  const DAY = 24 * 3600 * 1000;

  /** Compte créé en base : l'inscription par l'API est limitée à quelques-unes par minute. */
  const register = async (email: string) => {
    const user = await prisma.user.create({
      data: { email, passwordHash: 'x', emailVerifiedAt: new Date() },
    });
    return { token: jwt.sign({ sub: user.id, email }), id: user.id };
  };

  const send = (event: Record<string, unknown>, auth = `Bearer ${SECRET}`) =>
    request(httpServer(app))
      .post('/webhooks/revenuecat')
      .set('Authorization', auth)
      .send({ api_version: '1.0', event });

  const rcEvent = (
    userId: string,
    type: string,
    over: Record<string, unknown> = {},
  ): Record<string, unknown> => ({
    id: randomUUID(),
    type,
    app_user_id: userId,
    original_app_user_id: userId,
    product_id: 'captivia_premium_monthly',
    entitlement_ids: ['premium'],
    store: 'APP_STORE',
    environment: 'SANDBOX',
    original_transaction_id: `otx-${userId}`,
    transaction_id: `tx-${randomUUID()}`,
    event_timestamp_ms: Date.now(),
    expiration_at_ms: Date.now() + 30 * DAY,
    ...over,
  });

  const status = async (token: string) =>
    bodyOf<SubscriptionStatus>(
      await request(httpServer(app))
        .get('/users/me/subscription')
        .set('Authorization', `Bearer ${token}`)
        .expect(200),
    );

  beforeAll(async () => {
    process.env.REVENUECAT_WEBHOOK_SECRET = SECRET;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideModule(CacheModule)
      .useModule(TestCacheModule)
      .compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    if (previousSecret === undefined)
      delete process.env.REVENUECAT_WEBHOOK_SECRET;
    else process.env.REVENUECAT_WEBHOOK_SECRET = previousSecret;
    await app.close();
  });

  it('401 sans secret ou avec un mauvais secret', async () => {
    const u = await register(`iap-auth-${stamp}@captivia.com`);
    await request(httpServer(app))
      .post('/webhooks/revenuecat')
      .send({ event: rcEvent(u.id, 'INITIAL_PURCHASE') })
      .expect(401);
    await send(rcEvent(u.id, 'INITIAL_PURCHASE'), 'Bearer wrong-secret').expect(
      401,
    );
    await send(rcEvent(u.id, 'INITIAL_PURCHASE'), SECRET.slice(0, -1)).expect(
      401,
    );
    expect(await prisma.subscription.count({ where: { userId: u.id } })).toBe(
      0,
    );
  });

  it('INITIAL_PURCHASE → premium ; rejeu du même event.id idempotent ; EXPIRATION → non premium', async () => {
    const u = await register(`iap-buy-${stamp}@captivia.com`);
    expect((await status(u.token)).premium).toBe(false);

    const purchase = rcEvent(u.id, 'INITIAL_PURCHASE');
    const r1 = await send(purchase).expect(200);
    expect(bodyOf<WebhookOutcome>(r1).outcome).toBe('applied');
    const s1 = await status(u.token);
    expect(s1).toMatchObject({
      premium: true,
      isPremium: true,
      source: 'APPLE',
      status: 'ACTIVE',
      productId: 'captivia_premium_monthly',
      willRenew: true,
      manageUrl: 'https://apps.apple.com/account/subscriptions',
    });
    const me = await request(httpServer(app))
      .get('/auth/me')
      .set('Authorization', `Bearer ${u.token}`)
      .expect(200);
    expect(bodyOf<{ isPremium: boolean }>(me).isPremium).toBe(true);

    const r2 = await send(purchase).expect(200);
    expect(bodyOf<WebhookOutcome>(r2).outcome).toBe('duplicate');
    expect(
      await prisma.paymentEvent.count({
        where: { eventId: purchase.id as string },
      }),
    ).toBe(1);
    expect(await prisma.subscription.count({ where: { userId: u.id } })).toBe(
      1,
    );

    await send(
      rcEvent(u.id, 'EXPIRATION', { expiration_at_ms: Date.now() - 1000 }),
    ).expect(200);
    const s2 = await status(u.token);
    expect(s2.premium).toBe(false);
    expect(s2.status).toBe('EXPIRED');
  });

  it("CANCELLATION conserve l'accès jusqu'à l'échéance ; remboursement → accès retiré", async () => {
    const u = await register(`iap-cancel-${stamp}@captivia.com`);
    await send(
      rcEvent(u.id, 'INITIAL_PURCHASE', { store: 'PLAY_STORE' }),
    ).expect(200);
    await send(
      rcEvent(u.id, 'CANCELLATION', {
        store: 'PLAY_STORE',
        cancel_reason: 'UNSUBSCRIBE',
      }),
    ).expect(200);
    const s1 = await status(u.token);
    expect(s1).toMatchObject({
      premium: true,
      status: 'CANCELLED',
      willRenew: false,
      source: 'GOOGLE',
    });
    expect(s1.manageUrl).toContain('play.google.com');

    await send(
      rcEvent(u.id, 'CANCELLATION', {
        store: 'PLAY_STORE',
        cancel_reason: 'CUSTOMER_SUPPORT',
      }),
    ).expect(200);
    const s2 = await status(u.token);
    expect(s2.premium).toBe(false);
    expect(s2.status).toBe('REFUNDED');
  });

  describe('paiement refusé par la banque', () => {
    const GRACE = 16 * DAY;
    /** Les deux avis d'un même incident, à une seconde d'écart. */
    const incident = async (name: string, periodEnd: number) => {
      const u = await register(`iap-${name}-${stamp}@captivia.com`);
      const at = Date.now();
      await send(
        rcEvent(u.id, 'INITIAL_PURCHASE', {
          event_timestamp_ms: at - DAY,
          expiration_at_ms: at + 1000,
        }),
      ).expect(200);
      const period = { expiration_at_ms: at + periodEnd };
      return {
        u,
        issue: (over = {}) =>
          rcEvent(u.id, 'BILLING_ISSUE', {
            ...period,
            event_timestamp_ms: at,
            grace_period_expiration_at_ms: at + GRACE,
            ...over,
          }),
        cancellation: () =>
          rcEvent(u.id, 'CANCELLATION', {
            ...period,
            event_timestamp_ms: at + 1,
            cancel_reason: 'BILLING_ERROR',
          }),
      };
    };
    const inGrace = async (token: string) => {
      const s = await status(token);
      expect(s).toMatchObject({
        premium: true,
        status: 'IN_GRACE_PERIOD',
        willRenew: true,
      });
      const end = (s as unknown as { currentPeriodEnd: string })
        .currentPeriodEnd;
      expect(Date.parse(end)).toBeGreaterThan(Date.now() + GRACE - DAY);
    };

    it('l’annulation qui suit ne coupe pas le délai de grâce', async () => {
      const { u, issue, cancellation } = await incident('grace-a', -1000);
      await send(issue()).expect(200);
      await send(cancellation()).expect(200);
      await inGrace(u.token);
    });

    it('le délai de grâce s’applique même arrivé après l’annulation', async () => {
      const { u, issue, cancellation } = await incident('grace-b', -1000);
      await send(cancellation()).expect(200);
      expect(await status(u.token)).toMatchObject({
        premium: false,
        status: 'BILLING_ISSUE',
      });
      await send(issue()).expect(200);
      await inGrace(u.token);
    });

    it('les deux avis reçus ensemble donnent le délai de grâce', async () => {
      const { u, issue, cancellation } = await incident('grace-c', -1000);
      await Promise.all([
        send(issue()).expect(200),
        send(cancellation()).expect(200),
      ]);
      await inGrace(u.token);
    });

    it('sans délai de grâce, la période déjà payée reste due', async () => {
      const { u, issue } = await incident('paid', DAY);
      await send(issue({ grace_period_expiration_at_ms: null })).expect(200);
      expect(await status(u.token)).toMatchObject({
        premium: true,
        status: 'BILLING_ISSUE',
      });
    });

    it('puis le paiement passe, ou l’abonnement prend fin', async () => {
      const { u, issue, cancellation } = await incident('after', -1000);
      await send(issue()).expect(200);
      await send(cancellation()).expect(200);
      await send(rcEvent(u.id, 'RENEWAL')).expect(200);
      expect(await status(u.token)).toMatchObject({
        premium: true,
        status: 'ACTIVE',
        willRenew: true,
      });
      await send(
        rcEvent(u.id, 'EXPIRATION', { expiration_at_ms: Date.now() - 1000 }),
      ).expect(200);
      expect(await status(u.token)).toMatchObject({
        premium: false,
        status: 'EXPIRED',
      });
      // Un avis de grâce attardé ne rouvre pas un abonnement terminé.
      const late = await send(issue()).expect(200);
      expect(bodyOf<WebhookOutcome>(late).outcome).toBe('ignored_stale');
    });
  });

  describe('e-mails à l’abonné', () => {
    let sent: { to: string; subject: string }[];
    let spy: jest.SpyInstance;
    beforeEach(() => {
      sent = [];
      spy = jest.spyOn(app.get(MailService), 'send').mockImplementation((m) => {
        sent.push({ to: m.to, subject: m.subject });
        return Promise.resolve({ sent: true, simulated: true, attempts: 1 });
      });
    });
    afterEach(() => spy.mockRestore());

    const live = { environment: 'PRODUCTION' };
    const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

    it('un seul avis de paiement par incident, un seul avis de fin', async () => {
      const email = `iap-mail-${stamp}@captivia.com`;
      const u = await register(email);
      await prisma.user.update({
        where: { id: u.id },
        data: { locale: 'fr' },
      });
      sent.length = 0;
      await send(rcEvent(u.id, 'INITIAL_PURCHASE', live)).expect(200);
      await settle();
      expect(sent).toEqual([]);

      const issue = rcEvent(u.id, 'BILLING_ISSUE', {
        ...live,
        grace_period_expiration_at_ms: Date.now() + 5 * DAY,
      });
      await send(issue).expect(200);
      await send(issue).expect(200);
      await send(
        rcEvent(u.id, 'CANCELLATION', {
          ...live,
          cancel_reason: 'BILLING_ERROR',
        }),
      ).expect(200);
      await settle();
      expect(sent).toEqual([
        {
          to: email,
          subject: 'Captivia Premium\u00a0: votre paiement n’est pas passé',
        },
      ]);

      sent.length = 0;
      const over = { ...live, expiration_at_ms: Date.now() - 1000 };
      await send(rcEvent(u.id, 'EXPIRATION', over)).expect(200);
      await send(rcEvent(u.id, 'EXPIRATION', over)).expect(200);
      await settle();
      expect(sent).toEqual([
        { to: email, subject: 'Votre abonnement Captivia Premium a pris fin' },
      ]);
    });

    it('rien pour un achat d’essai, ni si Premium reste ouvert autrement', async () => {
      const trial = await register(`iap-mail-test-${stamp}@captivia.com`);
      const given = await register(`iap-mail-given-${stamp}@captivia.com`);
      await prisma.user.update({
        where: { id: given.id },
        data: { isPremium: true },
      });
      sent.length = 0;
      for (const [id, environment] of [
        [trial.id, 'SANDBOX'],
        [given.id, 'PRODUCTION'],
      ]) {
        await send(rcEvent(id, 'INITIAL_PURCHASE', { environment })).expect(
          200,
        );
        await send(
          rcEvent(id, 'EXPIRATION', {
            environment,
            expiration_at_ms: Date.now() - 1000,
          }),
        ).expect(200);
      }
      await settle();
      expect(sent).toEqual([]);
    });
  });

  it('un événement plus ancien que le dernier appliqué est ignoré', async () => {
    const u = await register(`iap-stale-${stamp}@captivia.com`);
    await send(rcEvent(u.id, 'INITIAL_PURCHASE')).expect(200);
    const stale = await send(
      rcEvent(u.id, 'EXPIRATION', {
        event_timestamp_ms: Date.now() - 3600_000,
      }),
    ).expect(200);
    expect(bodyOf<WebhookOutcome>(stale).outcome).toBe('ignored_stale');
    expect((await status(u.token)).premium).toBe(true);
  });

  it('app_user_id inconnu → 200 sans création', async () => {
    const ghost = randomUUID();
    const res = await send(rcEvent(ghost, 'INITIAL_PURCHASE')).expect(200);
    expect(bodyOf<WebhookOutcome>(res).outcome).toBe('ignored_unknown_user');
    expect(
      await prisma.subscription.count({
        where: { originalTransactionId: `otx-${ghost}` },
      }),
    ).toBe(0);
    expect(await prisma.user.count({ where: { id: ghost } })).toBe(0);
  });

  it('un opérateur reste premium sans abonnement', async () => {
    const u = await register(`iap-op-${stamp}@captivia.com`);
    await prisma.user.update({
      where: { id: u.id },
      data: { role: 'OPERATOR' },
    });
    const s = await status(u.token);
    expect(s).toMatchObject({
      premium: true,
      source: 'MANUAL',
      manageUrl: null,
    });
  });

  it('la limite « 1 animal gratuit » tombe pour un abonné store', async () => {
    const u = await register(`iap-limit-${stamp}@captivia.com`);
    const create = (name: string) =>
      request(httpServer(app))
        .post('/users/me/animals')
        .set('Authorization', `Bearer ${u.token}`)
        .send({ speciesId: 5221172, name });
    await create('Un').expect(201);
    await create('Deux').expect(403);
    await send(rcEvent(u.id, 'INITIAL_PURCHASE')).expect(200);
    await create('Deux').expect(201);
  });

  it('POST /users/me/subscription reste 501 (abonnement uniquement dans l’app mobile)', async () => {
    const u = await register(`iap-web-${stamp}@captivia.com`);
    const res = await request(httpServer(app))
      .post('/users/me/subscription')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ plan: 'monthly' })
      .expect(501);
    expect(bodyOf<ErrorBody>(res).message).toContain('application mobile');
  });
});
