import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { MailMessage, MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { CURRENT_TERMS_VERSION } from '../src/auth/auth.constants';
import { createTestApp } from './utils/create-app';
import { AuthBody, ErrorBody, IdBody, bodyOf } from './utils/http';

jest.setTimeout(60000);

const PASSWORD = 'gecko-lent-42';
const SPECIES_ID = 5221172;
const tag = `sec-${Date.now()}`;

interface SessionBody {
  id: string;
  device: { os: string | null; browser: string | null; app: boolean };
  lastActiveAt: string;
  current: boolean;
}

/**
 * Compte, appareils et adresse e-mail (AUTH-02 à AUTH-26). Chaque test arrive avec sa propre IP
 * (CF-Connecting-IP) : les limites par IP restent actives sans se mélanger.
 */
describe('Sécurité du compte (e2e)', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  const outbox: MailMessage[] = [];
  const guestIds: string[] = [];
  const previous = { ...process.env };
  let ip = 0;

  const email = (name: string) => `${name}-${tag}@captivia.local`;
  const http = (method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
    request(url)[method](path).set('CF-Connecting-IP', `203.0.113.${ip}`);
  const as = (
    token: string,
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
  ) => http(method, path).set('Authorization', `Bearer ${token}`);

  async function register(name: string, extra: object = {}): Promise<AuthBody> {
    const res = await http('post', '/auth/register')
      .send({
        email: email(name),
        password: PASSWORD,
        acceptTerms: true,
        ageConfirmed: true,
        ...extra,
      })
      .expect(201);
    // L'e-mail de vérification part sans attendre : il ne doit pas se mêler aux suivants.
    await settle();
    return bodyOf<AuthBody>(res);
  }
  async function login(name: string, userAgent = 'jest'): Promise<AuthBody> {
    const res = await http('post', '/auth/login')
      .set('User-Agent', userAgent)
      .send({ email: email(name), password: PASSWORD })
      .expect(200);
    return bodyOf<AuthBody>(res);
  }
  async function guest(extra: object = {}): Promise<AuthBody> {
    const res = await http('post', '/auth/guest').send(extra).expect(201);
    const created = bodyOf<AuthBody>(res);
    guestIds.push(created.user.id);
    return created;
  }
  async function addAnimal(token: string, name: string): Promise<string> {
    const res = await as(token, 'post', '/users/me/animals')
      .send({ speciesId: SPECIES_ID, name })
      .expect(201);
    return bodyOf<IdBody>(res).id;
  }
  const code = (res: { body: unknown }) => bodyOf<ErrorBody>(res).code;
  /** Laisse partir les envois « sans attendre ». */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
  const mailsTo = async (address: string) => {
    await settle();
    return outbox.filter((m) => m.to === address);
  };
  const linkToken = (message: MailMessage) =>
    /token=([A-Za-z0-9.-]+)/.exec(message.text)![1];

  beforeAll(async () => {
    process.env.CLIENT_IP_HEADER = 'cf-connecting-ip';
    process.env.FRONTEND_URL = 'https://captivia.example';
    ({ app, url } = await createTestApp());
    prisma = app.get(PrismaService);
    jest
      .spyOn(app.get(MailService), 'send')
      .mockImplementation((message: MailMessage) => {
        outbox.push(message);
        return Promise.resolve({ sent: true, simulated: true, attempts: 1 });
      });
    await prisma.speciesProfile.upsert({
      where: { speciesId: SPECIES_ID },
      update: {},
      create: {
        speciesId: SPECIES_ID,
        scientificName: 'Eublepharis macularius',
        commonNameFr: 'Gecko léopard',
        category: 'reptile',
        domesticationType: 'nac',
      },
    });
  });
  beforeEach(() => {
    ip += 1;
    outbox.length = 0;
  });
  afterAll(async () => {
    process.env = previous;
    if (!prisma) return;
    await prisma.user.deleteMany({
      where: {
        OR: [
          { email: { endsWith: `-${tag}@captivia.local` } },
          { id: { in: guestIds } },
        ],
      },
    });
    await app.close();
  });

  describe('langue, fuseau et profil', () => {
    it('le fuseau et la langue de l’appareil sont enregistrés à l’inscription et pour un invité', async () => {
      const account = await register('tz', {
        locale: 'pt',
        timezone: 'Atlantic/Azores',
      });
      expect(account.user).toMatchObject({
        locale: 'pt',
        timezone: 'Atlantic/Azores',
        createdAt: expect.any(String),
        termsOutdated: false,
      });
      const [mail] = await mailsTo(email('tz'));
      expect(mail.subject).toBe('Confirme o seu endereço de e-mail Captivia');
      expect(mail.text).toContain(
        'https://captivia.example/pt/verifier-email?token=',
      );

      const visitor = await guest({ timezone: 'America/Montreal' });
      expect(visitor.user.timezone).toBe('America/Montreal');
      expect(visitor.user).toMatchObject({ guestRetentionDays: 90 });
      // Fuseau inconnu du serveur : ignoré, l'inscription passe.
      const odd = await guest({ timezone: 'Mars/Olympus' });
      expect(odd.user.timezone).toBe('Europe/Paris');
    });

    it('langue inconnue refusée à l’inscription', async () => {
      await http('post', '/auth/register')
        .send({
          email: email('xx'),
          password: PASSWORD,
          locale: 'xx',
          acceptTerms: true,
          ageConfirmed: true,
        })
        .expect(400);
    });

    it('PATCH /users/me change la langue (invité compris) ; les e-mails suivent', async () => {
      const account = await register('lang', { locale: 'fr' });
      const res = await as(account.accessToken, 'patch', '/users/me')
        .send({ locale: 'de', timezone: 'Europe/Vienna' })
        .expect(200);
      expect(res.body).toMatchObject({
        id: account.user.id,
        locale: 'de',
        timezone: 'Europe/Vienna',
      });
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');

      outbox.length = 0;
      await http('post', '/auth/forgot-password')
        .send({ email: email('lang') })
        .expect(200);
      const [mail] = await mailsTo(email('lang'));
      expect(mail.html).toContain('lang="de"');
      expect(mail.text).toContain('https://captivia.example/de/reset-password');

      for (const bad of [
        { locale: 'nl' },
        { timezone: 'Mars/Olympus' },
        { role: 'OPERATOR' },
        { isPremium: true },
      ]) {
        await as(account.accessToken, 'patch', '/users/me')
          .send(bad)
          .expect(400);
      }
      const visitor = await guest();
      await as(visitor.accessToken, 'patch', '/users/me')
        .send({ locale: 'it' })
        .expect(200);
    });

    it('conditions mises à jour : signalées, puis acceptées dans leur version en vigueur seulement', async () => {
      const account = await register('terms');
      await prisma.user.update({
        where: { id: account.user.id },
        data: { termsVersion: '2025-01' },
      });
      const before = await as(account.accessToken, 'get', '/auth/me');
      expect(before.body).toMatchObject({ termsOutdated: true });
      expect(before.body).not.toHaveProperty('sessionId');
      // Rien n'est bloqué entre-temps.
      await as(account.accessToken, 'get', '/users/me/animals').expect(200);

      const old = await as(account.accessToken, 'post', '/users/me/terms')
        .send({ version: '2025-01' })
        .expect(409);
      expect(code(old)).toBe('TERMS_VERSION_MISMATCH');
      const ok = await as(account.accessToken, 'post', '/users/me/terms')
        .send({ version: CURRENT_TERMS_VERSION })
        .expect(200);
      expect(ok.body).toMatchObject({ termsOutdated: false });

      const visitor = await guest();
      const me = await as(visitor.accessToken, 'get', '/auth/me');
      expect(me.body).toMatchObject({ termsOutdated: false });
      await as(visitor.accessToken, 'post', '/users/me/terms')
        .send({ version: CURRENT_TERMS_VERSION })
        .expect(403);
    });
  });

  describe('mot de passe', () => {
    it('refuse un mot de passe trop courant ou trop long pour bcrypt, avec un code', async () => {
      const attempt = (password: string) =>
        http('post', '/auth/register').send({
          email: email('weak'),
          password,
          acceptTerms: true,
          ageConfirmed: true,
        });
      expect(code(await attempt('password123').expect(400))).toBe(
        'WEAK_PASSWORD',
      );
      // 78 caractères : bcrypt n'en lirait que 72 octets, sans le dire.
      expect(
        code(await attempt(`${'tortue verte '.repeat(6)}fin`).expect(400)),
      ).toBe('PASSWORD_TOO_LONG');
    });

    it('mauvais mot de passe : 401 INVALID_PASSWORD, puis 429 après 10 échecs quelle que soit l’adresse', async () => {
      const account = await register('guess');
      const wrong = () =>
        as(account.accessToken, 'post', '/auth/change-password').send({
          currentPassword: 'pas-celui-la',
          newPassword: 'tortue-verte-77',
        });
      expect(code(await wrong().expect(401))).toBe('INVALID_PASSWORD');
      for (let i = 1; i < 10; i++) {
        ip += 1;
        await wrong().expect(401);
      }
      ip += 1;
      const blocked = await wrong().expect(429);
      expect(code(blocked)).toBe('TOO_MANY_ATTEMPTS');
      // Même compteur pour les autres actions qui redemandent le mot de passe.
      await as(account.accessToken, 'delete', '/users/me')
        .send({ password: PASSWORD })
        .expect(429);
    });

    it('essais envoyés tous en même temps : dix vérifiés au plus', async () => {
      const account = await register('burst');
      const answers = await Promise.all(
        Array.from({ length: 25 }, (_, i) =>
          as(account.accessToken, 'post', '/auth/change-password').send({
            currentPassword: `essai-${i}-faux`,
            newPassword: 'nouvelle-phrase-42',
          }),
        ),
      );
      const count = (status: number) =>
        answers.filter((res) => res.status === status).length;
      expect([count(401), count(429)]).toEqual([10, 15]);
    });

    it('connexion : 10 échecs bloquent l’adresse fautive, pas le titulaire', async () => {
      await register('brute');
      const attempt = (password: string) =>
        http('post', '/auth/login').send({ email: email('brute'), password });
      // La limite par IP (10 / min) coïncide : on vérifie surtout que l'autre IP passe.
      for (let i = 0; i < 9; i++) await attempt('faux').expect(401);
      ip += 1;
      await attempt(PASSWORD).expect(200);
    });

    it('après un changement : avis par e-mail, autres appareils fermés, sessions au complet', async () => {
      const account = await register('changed', { locale: 'es' });
      const tablet = await login('changed');
      outbox.length = 0;
      const res = await as(account.accessToken, 'post', '/auth/change-password')
        .send({ currentPassword: PASSWORD, newPassword: 'tortue-verte-77' })
        .expect(200);
      await as(tablet.accessToken, 'get', '/auth/me').expect(401);
      const [mail] = await mailsTo(email('changed'));
      expect(mail.subject).toBe('Se ha cambiado tu contraseña de Captivia');
      expect(mail.text).toContain(
        'https://captivia.example/es/forgot-password',
      );
      expect(mail.text).not.toContain('token=');
      const sessions = bodyOf<SessionBody[]>(
        await as(
          bodyOf<AuthBody>(res).accessToken,
          'get',
          '/auth/sessions',
        ).expect(200),
      );
      expect(sessions).toHaveLength(1);
      expect(sessions[0].current).toBe(true);
    });

    it('réinitialisation : confirme l’adresse, prévient, et 5 e-mails par heure au plus', async () => {
      const account = await register('reset');
      outbox.length = 0;
      for (let i = 0; i < 7; i++) {
        await http('post', '/auth/forgot-password')
          .send({ email: email('reset') })
          .expect(200);
      }
      const mails = await mailsTo(email('reset'));
      expect(mails).toHaveLength(5);
      // Les demandes ignorées n'annulent pas le dernier lien envoyé.
      await http('post', '/auth/reset-password')
        .send({
          token: linkToken(mails[4]),
          newPassword: 'tortue-verte-77',
        })
        .expect(200);
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: account.user.id },
      });
      expect(user.emailVerifiedAt).toBeInstanceOf(Date);
      const after = await mailsTo(email('reset'));
      expect(after[5].subject).toBe(
        'Votre mot de passe Captivia a été modifié',
      );
    });
  });

  describe('appareils connectés', () => {
    it('liste, déconnecte un appareil sur-le-champ, jamais celui d’un autre compte', async () => {
      await register('devices');
      const phone = await login(
        'devices',
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      );
      const laptop = await login('devices', 'Firefox/133.0 (Windows NT 10.0)');
      // Une rotation ne crée pas un second appareil.
      const rotated = bodyOf<AuthBody>(
        await http('post', '/auth/refresh')
          .send({ refreshToken: laptop.refreshToken })
          .expect(200),
      );
      const list = bodyOf<SessionBody[]>(
        await as(rotated.accessToken, 'get', '/auth/sessions').expect(200),
      );
      expect(list).toHaveLength(3);
      expect(list[0].current).toBe(true);
      const phoneSession = list.find((s) => s.device.os === 'ios')!;
      expect(phoneSession).toMatchObject({
        current: false,
        device: { os: 'ios', browser: 'safari', app: false },
      });
      expect(Object.keys(phoneSession).sort()).toEqual([
        'current',
        'device',
        'id',
        'lastActiveAt',
      ]);

      const stranger = await register('devices-other');
      const refused = await as(
        stranger.accessToken,
        'delete',
        `/auth/sessions/${phoneSession.id}`,
      ).expect(404);
      expect(code(refused)).toBe('SESSION_NOT_FOUND');
      await as(phone.accessToken, 'get', '/auth/me').expect(200);

      await as(
        rotated.accessToken,
        'delete',
        `/auth/sessions/${phoneSession.id}`,
      ).expect(204);
      // Sans attendre l'expiration (30 min) de son access token.
      await as(phone.accessToken, 'get', '/auth/me').expect(401);
      await http('post', '/auth/refresh')
        .send({ refreshToken: phone.refreshToken })
        .expect(401);
      await as(rotated.accessToken, 'get', '/auth/me').expect(200);
    });
  });

  describe('changement d’adresse e-mail', () => {
    const change = (token: string, newEmail: string, password = PASSWORD) =>
      as(token, 'post', '/auth/change-email').send({ newEmail, password });
    const confirm = (token: string) =>
      http('post', '/auth/confirm-email-change').send({ token });

    it('lien à la nouvelle adresse, avis à l’ancienne, bascule à la confirmation seulement', async () => {
      const account = await register('move');
      await prisma.user.update({
        where: { id: account.user.id },
        data: { emailVerifiedAt: new Date() },
      });
      const tablet = await login('move');
      await http('post', '/auth/forgot-password').send({
        email: email('move'),
      });
      const resetToken = linkToken((await mailsTo(email('move'))).at(-1)!);
      outbox.length = 0;

      expect(
        code(
          await change(
            account.accessToken,
            email('moved'),
            'pas-celui-la',
          ).expect(401),
        ),
      ).toBe('INVALID_PASSWORD');
      expect(
        code(
          await change(account.accessToken, email('move').toUpperCase()).expect(
            400,
          ),
        ),
      ).toBe('SAME_EMAIL');
      await change(account.accessToken, ` ${email('moved').toUpperCase()} `)
        .expect(200)
        .expect({ pendingEmail: email('moved') });

      const [toNew] = await mailsTo(email('moved'));
      const [toOld] = await mailsTo(email('move'));
      expect(toNew.text).toContain(
        'https://captivia.example/fr/confirmer-adresse?token=',
      );
      expect(toOld.subject).toContain('Changement d’adresse demandé');
      expect(toOld.text).toContain(`m•••@captivia.local`);
      expect(toOld.text).not.toContain('token=');
      // Seule l'empreinte du lien est stockée ; l'adresse n'a pas encore changé.
      const token = linkToken(toNew);
      const row = await prisma.emailChangeToken.findFirstOrThrow({
        where: { userId: account.user.id },
      });
      expect(row.tokenHash).toMatch(/^[a-f0-9]{64}$/);
      expect(token).not.toContain(row.tokenHash);
      expect(
        (await as(account.accessToken, 'get', '/auth/me')).body,
      ).toMatchObject({ email: email('move') });

      await confirm(token)
        .expect(200)
        .expect({ email: email('moved'), alreadyConfirmed: false });
      expect(
        (await as(account.accessToken, 'get', '/auth/me').expect(200)).body,
      ).toMatchObject({ email: email('moved'), emailVerified: true });
      // L'appareil qui a fait la demande reste connecté, les autres non.
      await as(tablet.accessToken, 'get', '/auth/me').expect(401);
      await http('post', '/auth/login')
        .send({ email: email('move'), password: PASSWORD })
        .expect(401);
      // Le lien de réinitialisation envoyé à l'ancienne adresse ne vaut plus rien.
      await http('post', '/auth/reset-password')
        .send({ token: resetToken, newPassword: 'tortue-verte-77' })
        .expect(400);
      expect((await mailsTo(email('move'))).at(-1)!.subject).toBe(
        'L’adresse de votre compte Captivia a changé',
      );
      // Lien ouvert deux fois.
      await confirm(token)
        .expect(200)
        .expect({ email: email('moved'), alreadyConfirmed: true });
      expect(code(await confirm('a'.repeat(64)).expect(400))).toBe(
        'EMAIL_LINK_INVALID',
      );
    });

    it('adresse déjà prise : même réponse, seul son titulaire est prévenu', async () => {
      const account = await register('taker');
      await register('owner', { locale: 'en' });
      outbox.length = 0;
      await change(account.accessToken, email('owner'))
        .expect(200)
        .expect({ pendingEmail: email('owner') });
      const [mail] = await mailsTo(email('owner'));
      expect(mail.subject).toBe('This address already has a Captivia account');
      expect(mail.text).not.toContain('token=');
      // Adresse jamais confirmée : elle peut être celle d'un inconnu, on ne lui écrit pas.
      expect(await mailsTo(email('taker'))).toHaveLength(0);
    });

    it('adresse prise entre la demande et la confirmation : 409, rien ne change', async () => {
      const account = await register('slow');
      await change(account.accessToken, email('fast')).expect(200);
      const [mail] = await mailsTo(email('fast'));
      await register('fast');
      expect(code(await confirm(linkToken(mail)).expect(409))).toBe(
        'EMAIL_TAKEN',
      );
      expect(
        (await as(account.accessToken, 'get', '/auth/me')).body,
      ).toMatchObject({ email: email('slow') });
    });

    it('une demande par minute, cinq par jour ; la dernière adresse l’emporte ; un nouveau mot de passe annule tout', async () => {
      const account = await register('limits');
      await change(account.accessToken, email('l1')).expect(200);
      expect(
        code(await change(account.accessToken, email('l2')).expect(429)),
      ).toBe('EMAIL_CHANGE_LIMIT');
      const age = () =>
        prisma.$executeRaw`UPDATE "EmailChangeToken" SET "createdAt" = "createdAt" - interval '2 minutes' WHERE "userId" = ${account.user.id}`;
      await age();
      await change(account.accessToken, email('l2')).expect(200);
      const [first] = await mailsTo(email('l1'));
      const [second] = await mailsTo(email('l2'));
      await confirm(linkToken(first)).expect(400);

      await as(account.accessToken, 'post', '/auth/change-password')
        .send({ currentPassword: PASSWORD, newPassword: 'tortue-verte-77' })
        .expect(200);
      await confirm(linkToken(second)).expect(400);

      const again = bodyOf<AuthBody>(
        await http('post', '/auth/login')
          .send({ email: email('limits'), password: 'tortue-verte-77' })
          .expect(200),
      );
      for (const n of [3, 4, 5]) {
        ip += 1;
        await age();
        await change(
          again.accessToken,
          email(`l${n}`),
          'tortue-verte-77',
        ).expect(200);
      }
      await age();
      const over = await change(
        again.accessToken,
        email('l6'),
        'tortue-verte-77',
      ).expect(429);
      expect(bodyOf<{ retryAfter: number }>(over).retryAfter).toBeGreaterThan(
        3600,
      );
      expect(Number(over.headers['retry-after'])).toBeGreaterThan(3600);
    });

    it('jeton d’accès antérieur à la liste des appareils : le lien reste cliquable en entier', async () => {
      const account = await register('legacy');
      // Émis par la version précédente de l'API : pas de `sid`.
      const [, body] = account.accessToken.split('.');
      const {
        sid: _sid,
        exp: _exp,
        iat: _iat,
        ...claims
      } = JSON.parse(Buffer.from(body, 'base64url').toString()) as Record<
        string,
        unknown
      >;
      const legacy = app.get(JwtService).sign(claims);
      await change(legacy, email('legacy-new')).expect(200);
      const [mail] = await mailsTo(email('legacy-new'));
      // Un point final serait laissé hors du lien par la plupart des messageries.
      expect(linkToken(mail)).toMatch(/[A-Za-z0-9]$/);
      await http('post', '/auth/confirm-email-change')
        .send({ token: linkToken(mail) })
        .expect(200);
    });

    it('invité refusé', async () => {
      const visitor = await guest();
      const res = await change(visitor.accessToken, email('guest')).expect(403);
      expect(code(res)).toBe('GUEST_ACCOUNT');
    });
  });

  describe('rattacher l’animal d’un invité à un compte existant', () => {
    const claim = (token: string, guestRefreshToken: string) =>
      as(token, 'post', '/auth/claim-guest').send({ guestRefreshToken });

    it('compte sans animal : l’animal et tout ce qui le suit changent de propriétaire', async () => {
      const visitor = await guest();
      const animalId = await addAnimal(visitor.accessToken, 'Rex');
      const guestId = visitor.user.id;
      const routine = await prisma.routine.create({
        data: {
          animalId,
          type: 'nourrissage',
          frequency: 'daily',
          schedule: {},
        },
      });
      await prisma.notificationEvent.createMany({
        data: [
          {
            userId: guestId,
            type: 'Bain',
            scheduledAt: new Date(),
            animalId,
            routineId: routine.id,
            sourceKey: `routine:${routine.id}`,
          },
          {
            userId: guestId,
            type: 'Bain',
            scheduledAt: new Date(),
            sourceKey: 'pref:Bain',
          },
        ],
      });
      await prisma.expense.create({
        data: {
          userId: guestId,
          animalId,
          category: 'food',
          amountCents: 1250,
          currency: 'EUR',
          spentAt: new Date(),
        },
      });
      await prisma.habitatProject.create({
        data: { userId: guestId, animalId, name: 'Terrarium', snapshot: {} },
      });
      await prisma.notificationPreference.create({
        data: { userId: guestId, types: { Bain: true }, schedule: {} },
      });
      await prisma.user.update({
        where: { id: guestId },
        data: { points: 499 },
      });

      const notice = await prisma.clinicalVisitNotice.create({
        data: {
          userId: guestId,
          animalId,
          leaseUntil: new Date(Date.now() + 60_000),
        },
      });

      const account = await register('claimer');
      await prisma.user.update({
        where: { id: account.user.id },
        data: { points: 10 },
      });
      await claim(account.accessToken, visitor.refreshToken)
        .expect(200)
        .expect({ animals: [{ id: animalId, name: 'Rex' }] });

      const where = { userId: account.user.id };
      expect(await prisma.animal.count({ where })).toBe(1);
      expect(await prisma.expense.count({ where })).toBe(1);
      expect(await prisma.habitatProject.count({ where })).toBe(1);
      expect(await prisma.notificationPreference.count({ where })).toBe(1);
      expect(
        await prisma.clinicalVisitNotice.findUnique({
          where: { id: notice.id },
        }),
      ).toMatchObject({ userId: account.user.id, animalId, leaseUntil: null });
      expect(
        await prisma.notificationEvent.findMany({
          where,
          select: { sourceKey: true },
        }),
      ).toEqual([{ sourceKey: `routine:${routine.id}` }]);
      expect(
        await prisma.user.findUniqueOrThrow({ where: { id: account.user.id } }),
      ).toMatchObject({ points: 509, grade: 'silver' });
      // La session invitée n'existe plus : elle ne peut pas être rattachée deux fois.
      expect(
        await prisma.user.findUnique({ where: { id: guestId } }),
      ).toBeNull();
      expect(
        code(
          await claim(account.accessToken, visitor.refreshToken).expect(400),
        ),
      ).toBe('GUEST_SESSION_INVALID');
    });

    it('fuseaux différents : un soin déjà coché le reste, à la même heure', async () => {
      const visitor = await guest();
      const animalId = await addAnimal(visitor.accessToken, 'Iris');
      const routine = await prisma.routine.create({
        data: {
          animalId,
          type: 'nourrissage',
          frequency: 'daily',
          schedule: {},
        },
      });
      const sourceKey = `routine:${routine.id}`;
      await prisma.user.update({
        where: { id: visitor.user.id },
        data: { timezone: 'Europe/Paris' },
      });
      await prisma.notificationEvent.create({
        data: {
          userId: visitor.user.id,
          type: 'nourrissage',
          scheduledAt: new Date('2026-01-15T07:00:00Z'),
          status: 'done',
          animalId,
          routineId: routine.id,
          sourceKey,
        },
      });
      const account = await register('zones');
      await as(account.accessToken, 'patch', '/users/me')
        .send({ timezone: 'America/New_York' })
        .expect(200);
      await claim(account.accessToken, visitor.refreshToken).expect(200);
      const at = async () =>
        (
          await prisma.notificationEvent.findFirstOrThrow({
            where: { userId: account.user.id, sourceKey },
          })
        ).scheduledAt.toISOString();
      expect(await at()).toBe('2026-01-15T13:00:00.000Z');

      // Le profil change le fuseau de la même façon que la page des rappels.
      await as(account.accessToken, 'patch', '/users/me')
        .send({ timezone: 'Europe/Paris' })
        .expect(200);
      expect(await at()).toBe('2026-01-15T07:00:00.000Z');
    });

    it('un animal archivé n’occupe pas la place du compte gratuit', async () => {
      const visitor = await guest();
      await addAnimal(visitor.accessToken, 'Milo');
      const account = await register('archived');
      const kept = await addAnimal(account.accessToken, 'Nala');
      await prisma.animal.update({
        where: { id: kept },
        data: { archivedAt: new Date() },
      });
      await claim(account.accessToken, visitor.refreshToken).expect(200);
    });

    it('réponse perdue au dernier renouvellement : l’ancien jeton suffit encore, sauf s’il a été remplacé pour de bon', async () => {
      const visitor = await guest();
      await addAnimal(visitor.accessToken, 'Pixel');
      const refresh = (refreshToken: string) =>
        http('post', '/auth/refresh').send({ refreshToken }).expect(200);
      // La réponse n'arrive jamais : l'appareil ne connaît que l'ancien jeton.
      await refresh(visitor.refreshToken);
      const account = await register('lost');
      await claim(account.accessToken, visitor.refreshToken).expect(200);
      expect(
        await prisma.animal.count({ where: { userId: account.user.id } }),
      ).toBe(1);

      const other = await guest();
      const next = bodyOf<AuthBody>(await refresh(other.refreshToken));
      await refresh(next.refreshToken);
      const second = await register('replayed');
      expect(
        code(await claim(second.accessToken, other.refreshToken).expect(400)),
      ).toBe('GUEST_SESSION_INVALID');
    });

    it('plus de place : 403, et l’invité garde tout ; possible une fois Premium', async () => {
      const visitor = await guest();
      const animalId = await addAnimal(visitor.accessToken, 'Milo');
      const account = await register('full');
      await addAnimal(account.accessToken, 'Nala');
      expect(
        code(
          await claim(account.accessToken, visitor.refreshToken).expect(403),
        ),
      ).toBe('ANIMAL_LIMIT');
      await as(
        visitor.accessToken,
        'get',
        `/users/me/animals/${animalId}`,
      ).expect(200);

      await prisma.user.update({
        where: { id: account.user.id },
        data: { isPremium: true },
      });
      await claim(account.accessToken, visitor.refreshToken).expect(200);
      expect(
        await prisma.animal.count({ where: { userId: account.user.id } }),
      ).toBe(2);
    });

    it('jamais avec la session d’un compte, ni depuis un invité', async () => {
      const victim = await register('victim');
      await addAnimal(victim.accessToken, 'Kiwi');
      const account = await register('thief');
      await claim(account.accessToken, victim.refreshToken).expect(400);
      await claim(account.accessToken, account.refreshToken).expect(400);
      expect(
        await prisma.animal.count({ where: { userId: victim.user.id } }),
      ).toBe(1);
      const a = await guest();
      const b = await guest();
      await claim(a.accessToken, b.refreshToken).expect(403);
    });
  });

  describe('suppression et export', () => {
    it('le compte supprimé est confirmé par e-mail, abonnement de boutique rappelé', async () => {
      const account = await register('bye', { locale: 'en' });
      await prisma.subscription.create({
        data: {
          userId: account.user.id,
          source: 'APPLE',
          productId: 'premium',
          status: 'ACTIVE',
          originalTransactionId: `tx-${tag}`,
          currentPeriodEnd: new Date(Date.now() + 86_400_000),
        },
      });
      outbox.length = 0;
      await as(account.accessToken, 'delete', '/users/me')
        .send({ password: PASSWORD })
        .expect(204);
      const [mail] = await mailsTo(email('bye'));
      expect(mail.subject).toBe('Your Captivia account has been deleted');
      expect(mail.text).toContain('App Store');
    });

    it('export v5 : habitats, quiz, dépenses, gardes, abonnements ; aucune empreinte', async () => {
      const account = await register('export');
      const userId = account.user.id;
      const animalId = await addAnimal(account.accessToken, 'Export');
      await prisma.environmentReading.create({
        data: { animalId, takenAt: new Date(), temperatureC: 28 },
      });
      await prisma.habitatProject.create({
        data: { userId, animalId, name: 'Terrarium', snapshot: { v: 1 } },
      });
      await prisma.quizRun.create({
        data: {
          userId,
          category: 'reptiles',
          difficulty: 'easy',
          questionIds: Array.from({ length: 20 }, (_, i) => `q${i + 1}`),
          expiresAt: new Date(),
          answers: {
            create: {
              questionId: 'q1',
              position: 0,
              selected: 2,
              correct: true,
            },
          },
        },
      });
      await prisma.careShare.create({
        data: {
          userId,
          tokenHash: 'c'.repeat(64),
          label: 'Week-end',
          startsAt: new Date(),
          endsAt: new Date(Date.now() + 86_400_000),
          animals: { create: { animalId } },
        },
      });
      await prisma.paymentEvent.create({
        data: {
          provider: 'revenuecat',
          eventId: `ev-${tag}`,
          type: 'RENEWAL',
          userId,
          payload: { secret: 'technique' },
        },
      });
      await as(account.accessToken, 'post', '/auth/change-email')
        .send({ newEmail: email('export-new'), password: PASSWORD })
        .expect(200);

      const res = await as(
        account.accessToken,
        'get',
        '/users/me/export',
      ).expect(200);
      expect(res.body).toMatchObject({
        exportVersion: 5,
        animals: [{ environmentReadings: [{ temperatureC: 28 }] }],
        habitatProjects: [{ name: 'Terrarium', snapshot: { v: 1 } }],
        quizRuns: [{ answers: [{ questionId: 'q1', correct: true }] }],
        careShares: [{ label: 'Week-end', animalIds: [animalId] }],
        paymentEvents: [{ type: 'RENEWAL', outcome: 'applied' }],
        emailChanges: [{ newEmail: email('export-new') }],
        subscriptions: [],
        expenses: [],
      });
      const raw = JSON.stringify(res.body);
      for (const secret of ['tokenHash', 'passwordHash', 'technique']) {
        expect(raw).not.toContain(secret);
      }
    });
  });
});
