import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AuthBody, IdBody, bodyOf, httpServer } from './utils/http';
import { AppModule } from '../src/app.module';
import { CacheModule } from '../src/cache/cache.module';
import { TestCacheModule } from './test-cache.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { MailService } from '../src/mail/mail.service';
import {
  AuthRateLimitGuard,
  SIGHTING_LIMIT_PER_VISITOR,
  SightingRateLimitGuard,
} from '../src/common/guards/rate-limit.guard';
import {
  PublicAnimalProfile,
  SIGHTING_LIMIT_PER_ANIMAL,
} from '../src/animals/public-animal.service';
import type { LostNoticeState } from '../src/animals/lost-notice.service';

/** Avis de recherche : ouvert à tout compte, page publique pendant l'avis, message relayé. */
describe('Avis de recherche (animal perdu)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sendMail: jest.SpyInstance;
  let visitorGuard: jest.SpyInstance;
  let authGuard: jest.SpyInstance;
  const stamp = Date.now();
  const previousPublicUrl = process.env.PUBLIC_WEB_URL;
  const userIds: string[] = [];

  interface Owner {
    token: string;
    id: string;
    email: string;
    animalId: string;
  }

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const today = () => new Date().toISOString().slice(0, 10);

  const createAnimal = async (token: string, name: string) => {
    const res = await request(httpServer(app))
      .post('/users/me/animals')
      .set(auth(token))
      .send({
        speciesId: 5221172,
        name,
        sex: 'female',
        birthDate: '2021-06-15T00:00:00.000Z',
        notes: 'SECRET-NOTE',
        photos: ['https://img.example.test/moka.jpg'],
      })
      .expect(201);
    return bodyOf<IdBody>(res).id;
  };

  /** Compte gratuit avec un animal ; `verified` : adresse e-mail confirmée. */
  const owner = async (key: string, verified = true): Promise<Owner> => {
    const email = `ln-${key}-${stamp}@captivia.com`;
    const res = await request(httpServer(app))
      .post('/auth/register')
      .send({
        email,
        password: 'password123',
        acceptTerms: true,
        ageConfirmed: true,
      })
      .expect(201);
    const { accessToken: token, user } = bodyOf<AuthBody>(res);
    userIds.push(user.id);
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: verified ? new Date() : null, locale: 'fr' },
    });
    const animalId = await createAnimal(token, `Moka ${key}`);
    // L'inscription envoie son propre e-mail (vérification) : hors sujet ici.
    sendMail.mockClear();
    return {
      token,
      id: user.id,
      email,
      animalId,
    };
  };

  const publish = (o: Owner, body: object) =>
    request(httpServer(app))
      .put(`/users/me/animals/${o.animalId}/lost-notice?locale=fr`)
      .set(auth(o.token))
      .send(body);

  const publicPage = (slug: string | null) =>
    request(httpServer(app)).get(`/public/animal/${slug}`);

  const sighting = (slug: string | null, body: object) =>
    request(httpServer(app))
      .post(`/public/animal/${slug}/sightings`)
      .send(body);

  beforeAll(async () => {
    process.env.PUBLIC_WEB_URL = 'https://app.example.test/';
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
    sendMail = jest
      .spyOn(app.get(MailService), 'send')
      .mockResolvedValue({ sent: true, simulated: true, attempts: 1 });
    // Tous les tests partagent l'adresse 127.0.0.1 : la limite par visiteur a son propre test, celle
    // des inscriptions aussi (auth).
    authGuard = jest
      .spyOn(AuthRateLimitGuard.prototype, 'canActivate')
      .mockResolvedValue(true);
    visitorGuard = jest
      .spyOn(SightingRateLimitGuard.prototype, 'canActivate')
      .mockResolvedValue(true);
  });

  beforeEach(() => {
    sendMail.mockClear();
    sendMail.mockResolvedValue({ sent: true, simulated: true, attempts: 1 });
  });

  afterAll(async () => {
    if (previousPublicUrl === undefined) delete process.env.PUBLIC_WEB_URL;
    else process.env.PUBLIC_WEB_URL = previousPublicUrl;
    visitorGuard?.mockRestore();
    authGuard?.mockRestore();
    await prisma.animal.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    if (app) await app.close();
  });

  it('compte gratuit : l’avis ouvre la page publique, sans rendre public le reste', async () => {
    const o = await owner('gratuit');
    await prisma.animal.update({
      where: { id: o.animalId },
      data: { identificationNumber: '250268500123456', sterilized: true },
    });
    await prisma.vaccination.create({
      data: {
        animalId: o.animalId,
        name: 'SECRET-VACCIN',
        date: new Date('2024-05-01T00:00:00.000Z'),
      },
    });

    const res = await publish(o, {
      since: '2026-12-01',
      place: '  Rue des Lilas,\nMontreuil ',
      message: 'Très craintive.\n\n\n\nNe pas courir après elle.',
      contact: '06 12 34 56 78',
      distinctiveMarks: 'Tache blanche sur le museau',
    }).expect(200);
    const state = bodyOf<LostNoticeState>(res);
    expect(state).toMatchObject({
      active: true,
      online: true,
      since: '2026-12-01',
      place: 'Rue des Lilas, Montreuil',
      contact: { kind: 'phone', value: '06 12 34 56 78' },
      relay: true,
    });
    expect(state.url).toBe(
      `https://app.example.test/fr/animal-public/${state.slug}`,
    );

    const page = await publicPage(state.slug).expect(200);
    const profile = bodyOf<PublicAnimalProfile>(page);
    expect(Object.keys(profile).sort()).toEqual(
      ['birthYear', 'lost', 'name', 'photo', 'sex', 'species'].sort(),
    );
    expect(Object.keys(profile.species ?? {}).sort()).toEqual([
      'category',
      'commonName',
      'names',
      'scientificName',
    ]);
    expect(profile.lost).toEqual({
      since: '2026-12-01',
      place: 'Rue des Lilas, Montreuil',
      message: 'Très craintive.\n\nNe pas courir après elle.',
      contact: { kind: 'phone', value: '06 12 34 56 78' },
      distinctiveMarks: 'Tache blanche sur le museau',
      sterilized: true,
      identified: true,
      relay: true,
    });
    const raw = JSON.stringify(profile);
    for (const secret of [
      '250268500123456',
      'SECRET',
      o.animalId,
      o.id,
      o.email,
    ]) {
      expect(raw).not.toContain(secret);
    }
    expect(page.headers['cache-control']).toBe('no-store');
  });

  it('« retrouvé » efface tout de suite les informations publiques, la fiche garde les signes', async () => {
    const o = await owner('retrouve');
    const { slug } = bodyOf<LostNoticeState>(
      await publish(o, {
        since: today(),
        contact: '06 12 34 56 78',
        distinctiveMarks: 'Oreille fendue',
      }).expect(200),
    );
    await publicPage(slug).expect(200);

    const closed = await request(httpServer(app))
      .delete(`/users/me/animals/${o.animalId}/lost-notice`)
      .set(auth(o.token))
      .expect(200);
    expect(bodyOf<LostNoticeState>(closed)).toMatchObject({
      active: false,
      online: false,
      since: null,
      contact: null,
    });
    await publicPage(slug).expect(404);
    await sighting(slug, { message: 'Je l’ai vu' }).expect(404);
    expect(
      await prisma.animal.findUnique({
        where: { id: o.animalId },
        select: {
          lostSince: true,
          lostPlace: true,
          lostMessage: true,
          lostContact: true,
          distinctiveMarks: true,
        },
      }),
    ).toEqual({
      lostSince: null,
      lostPlace: null,
      lostMessage: null,
      lostContact: null,
      distinctiveMarks: 'Oreille fendue',
    });
  });

  it('lien d’un ancien abonné : la même réponse qu’un lien inconnu, puis la page revient avec un avis', async () => {
    const o = await owner('ancien');
    await prisma.user.update({
      where: { id: o.id },
      data: { isPremium: true },
    });
    const link = await request(httpServer(app))
      .patch(`/users/me/animals/${o.animalId}/public-link`)
      .set(auth(o.token))
      .send({ enabled: true, showHealth: true })
      .expect(200);
    const { slug } = bodyOf<LostNoticeState>(link);
    const online = await publicPage(slug).expect(200);
    expect(bodyOf<PublicAnimalProfile>(online).lost).toBeUndefined();

    await prisma.user.update({
      where: { id: o.id },
      data: { isPremium: false },
    });
    const muted = await publicPage(slug).expect(404);
    const unknown = await publicPage('AAAAAAAAAAAAAAAAAAAAAAAA').expect(404);
    expect(bodyOf<{ message: string }>(muted).message).toBe(
      bodyOf<{ message: string }>(unknown).message,
    );

    // Même slug : le QR code déjà gravé sur la médaille sert à nouveau.
    const state = bodyOf<LostNoticeState>(
      await publish(o, { since: today(), contact: 'moi@example.test' }).expect(
        200,
      ),
    );
    expect(state.slug).toBe(slug);
    const page = await publicPage(slug).expect(200);
    expect(bodyOf<PublicAnimalProfile>(page).lost?.contact).toEqual({
      kind: 'email',
      value: 'moi@example.test',
    });
    // Les vaccins suivent le lien permanent, pas l'avis.
    expect(bodyOf<PublicAnimalProfile>(page).vaccinations).toBeUndefined();
  });

  it('refuse un invité, un animal d’autrui, un animal archivé et un avis où personne ne peut répondre', async () => {
    const guest = await request(httpServer(app)).post('/auth/guest').send({});
    const { accessToken, user } = bodyOf<AuthBody>(guest);
    userIds.push(user.id);
    const guestAnimal = await createAnimal(accessToken, 'Invité');
    const refused = await request(httpServer(app))
      .put(`/users/me/animals/${guestAnimal}/lost-notice`)
      .set(auth(accessToken))
      .send({ since: today(), contact: '06 12 34 56 78' })
      .expect(403);
    expect(bodyOf<{ code: string }>(refused).code).toBe('GUEST_ACCOUNT');

    const o = await owner('refus', false);
    await request(httpServer(app))
      .put(`/users/me/animals/${o.animalId}/lost-notice`)
      .set(auth(accessToken))
      .send({ since: today(), contact: '06 12 34 56 78' })
      .expect(403);

    const unreachable = await publish(o, { since: today() }).expect(400);
    expect(bodyOf<{ code: string }>(unreachable).code).toBe(
      'LOST_CONTACT_REQUIRED',
    );
    // Adresse du compte non confirmée : un téléphone suffit, le message relayé est masqué.
    const { slug, relay } = bodyOf<LostNoticeState>(
      await publish(o, { since: today(), contact: '06 12 34 56 78' }).expect(
        200,
      ),
    );
    expect(relay).toBe(false);
    await sighting(slug, { message: 'Je l’ai vu' }).expect(404);

    await prisma.animal.update({
      where: { id: o.animalId },
      data: { archivedAt: new Date(), archiveReason: 'other' },
    });
    await publicPage(slug).expect(404);
    await publish(o, { since: today(), contact: '06 12 34 56 78' }).expect(409);
  });

  it('refuse un avis invalide', async () => {
    const o = await owner('invalide');
    for (const body of [
      {},
      { since: '2026-02-30' },
      { since: '2099-01-01' },
      { since: '01/12/2026' },
      { since: '2026-12-01', contact: 'javascript:alert(1)' },
      { since: '2026-12-01', message: 'x'.repeat(501) },
      { since: '2026-12-01', place: 'x'.repeat(201) },
      { since: '2026-12-01', publicSlug: 'force' },
    ]) {
      await publish(o, body).expect(400);
    }
  });

  it('relaie « J’ai vu cet animal » sans dévoiler l’adresse, et sans HTML actif', async () => {
    const o = await owner('relais');
    const { slug } = bodyOf<LostNoticeState>(
      await publish(o, { since: today() }).expect(200),
    );
    const res = await sighting(slug, {
      message: '<script>alert(1)</script>\u0000 vers la gare',
      contact: '07 00 00 00 00',
    }).expect(202);
    expect(res.body).toEqual({ status: 'sent' });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = (
      sendMail.mock.calls as [
        { to: string; subject: string; text: string; html: string },
      ][]
    )[0][0];
    expect(mail.to).toBe(o.email);
    expect(mail.html).not.toContain('<script>');
    expect(mail.text).toContain('07 00 00 00 00');
    expect(mail.text).toContain(
      `https://app.example.test/fr/mes-animaux/${o.animalId}`,
    );
    expect(
      JSON.stringify(res.body) + JSON.stringify(res.headers),
    ).not.toContain(o.email);
  });

  it('robot (champ invisible rempli) : même réponse, aucun e-mail', async () => {
    const o = await owner('robot');
    const { slug } = bodyOf<LostNoticeState>(
      await publish(o, { since: today() }).expect(200),
    );
    await sighting(slug, { message: 'Bonjour', website: 'x' }).expect(202);
    expect(sendMail).not.toHaveBeenCalled();
    await sighting(slug, { message: '   ' }).expect(400);
  });

  it('e-mail non parti : 503 avec un code, jamais un faux « envoyé »', async () => {
    const o = await owner('panne');
    const { slug } = bodyOf<LostNoticeState>(
      await publish(o, { since: today() }).expect(200),
    );
    sendMail.mockResolvedValue({ sent: false, simulated: false, attempts: 3 });
    const res = await sighting(slug, { message: 'Je l’ai vu' }).expect(503);
    expect(bodyOf<{ code: string }>(res).code).toBe('SIGHTING_NOT_SENT');
  });

  it('limite les messages par animal, puis par visiteur', async () => {
    const o = await owner('limite');
    const { slug } = bodyOf<LostNoticeState>(
      await publish(o, { since: today() }).expect(200),
    );
    for (let i = 0; i < SIGHTING_LIMIT_PER_ANIMAL; i++) {
      await sighting(slug, { message: `Message ${i}` }).expect(202);
    }
    await sighting(slug, { message: 'Un de trop' }).expect(429);
    expect(sendMail).toHaveBeenCalledTimes(SIGHTING_LIMIT_PER_ANIMAL);

    visitorGuard.mockRestore();
    const other = await owner('limite2');
    const second = bodyOf<LostNoticeState>(
      await publish(other, { since: today() }).expect(200),
    );
    for (let i = 0; i < SIGHTING_LIMIT_PER_VISITOR; i++) {
      await sighting(second.slug, { message: `Message ${i}` }).expect(202);
    }
    const blocked = await sighting(second.slug, { message: 'Stop' }).expect(
      429,
    );
    expect(blocked.headers['retry-after']).toBeDefined();
  });
});
