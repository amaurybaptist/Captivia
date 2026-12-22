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
import {
  LostNoticeService,
  type LostNoticeState,
} from '../src/animals/lost-notice.service';
import { eraseLostNotice } from '../src/animals/lost-notice.policy';

const DAY_MS = 86_400_000;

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
        password: 'Motdepasse-e2e-42',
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
      `https://app.example.test/animal-public/${state.slug}`,
    );

    const page = await publicPage(state.slug).expect(200);
    const profile = bodyOf<PublicAnimalProfile>(page);
    expect(Object.keys(profile).sort()).toEqual(
      ['birthYear', 'lost', 'name', 'photo', 'sex', 'species'].sort(),
    );
    expect(Object.keys(profile.species ?? {}).sort()).toEqual([
      'category',
      'commonName',
      'group',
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
      message: '<script>alert(1)</script>\ud83d vers la gare',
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

    // Une panne ne consomme pas la limite de l'animal : au retour, les messages passent.
    for (let i = 0; i < SIGHTING_LIMIT_PER_ANIMAL; i++) {
      await sighting(slug, { message: 'Je l’ai vu' }).expect(503);
    }
    sendMail.mockResolvedValue({ sent: true, simulated: false, attempts: 1 });
    await sighting(slug, { message: 'Je l’ai vu' }).expect(202);
  });

  it('émoji coupé en deux : le reste du texte est publié', async () => {
    const o = await owner('emoji');
    const res = await publish(o, {
      since: today(),
      place: 'Gare\ud83d',
      message: 'Craintive \udc08',
    }).expect(200);
    expect(bodyOf<LostNoticeState>(res)).toMatchObject({
      place: 'Gare',
      message: 'Craintive',
    });
  });

  const check = (o: Owner) =>
    prisma.notificationEvent.findUnique({
      where: { occurrenceKey: `lost-notice:${o.animalId}` },
    });
  /** Recule l'échéance de l'avis, comme si `days` jours étaient passés depuis sa confirmation. */
  const age = async (o: Owner, days: number) => {
    await prisma.notificationEvent.update({
      where: { occurrenceKey: `lost-notice:${o.animalId}` },
      data: { scheduledAt: new Date(Date.now() + (30 - days) * DAY_MS) },
    });
  };
  const state = async (o: Owner) =>
    bodyOf<LostNoticeState>(
      await request(httpServer(app))
        .get(`/users/me/animals/${o.animalId}/lost-notice`)
        .set(auth(o.token))
        .expect(200),
    );
  const confirm = (o: Owner) =>
    request(httpServer(app))
      .post(`/users/me/animals/${o.animalId}/lost-notice/confirm`)
      .set(auth(o.token));
  const mailsTo = (o: Owner) =>
    (sendMail.mock.calls as [{ to: string; text: string }][]).filter(
      ([mail]) => mail.to === o.email,
    );

  it('« Toujours perdu ? » : demandé après 30 jours, par un seul e-mail, puis l’avis repart', async () => {
    const o = await owner('question');
    // Perdu depuis longtemps mais avis publié aujourd'hui : c'est la publication qui compte.
    const { slug } = bodyOf<LostNoticeState>(
      await publish(o, { since: '2020-01-01' }).expect(200),
    );
    const service = app.get(LostNoticeService);
    await age(o, 29);
    expect(await state(o)).toMatchObject({ active: true, askStillLost: false });
    await service.askStillLost();
    expect(mailsTo(o)).toHaveLength(0);

    await age(o, 31);
    expect(await state(o)).toMatchObject({ active: true, askStillLost: true });
    // Envoi en panne : rien n'est noté, l'e-mail repart à l'exécution suivante.
    sendMail.mockResolvedValue({ sent: false, simulated: false, attempts: 3 });
    await service.askStillLost();
    sendMail.mockClear();
    sendMail.mockResolvedValue({ sent: true, simulated: true, attempts: 1 });
    await Promise.all([service.askStillLost(), service.askStillLost()]);
    await service.askStillLost();
    expect(mailsTo(o)).toHaveLength(1);
    expect(mailsTo(o)[0][0].text).toContain(`/mes-animaux/${o.animalId}#avis`);
    await publicPage(slug).expect(200);

    const renewed = bodyOf<LostNoticeState>(await confirm(o).expect(200));
    expect(renewed).toMatchObject({ active: true, askStillLost: false });
    expect(renewed.onlineUntil).toBe(
      new Date(Date.now() + 90 * DAY_MS).toISOString().slice(0, 10),
    );
  });

  it('90 jours sans réponse : plus rien de public, brouillon gardé, remis en ligne en un geste', async () => {
    const o = await owner('brouillon');
    const { slug } = bodyOf<LostNoticeState>(
      await publish(o, {
        since: today(),
        place: 'Rue des Lilas',
        contact: '06 12 34 56 78',
      }).expect(200),
    );
    await age(o, 89);
    await publicPage(slug).expect(200);
    await age(o, 91);
    await publicPage(slug).expect(404);
    await sighting(slug, { message: 'Je l’ai vu' }).expect(404);
    await app.get(LostNoticeService).askStillLost();
    expect(mailsTo(o)).toHaveLength(0);
    expect(await state(o)).toMatchObject({
      active: false,
      online: false,
      lapsed: true,
      askStillLost: false,
      onlineUntil: null,
      place: 'Rue des Lilas',
      contact: { kind: 'phone', value: '06 12 34 56 78' },
    });

    // La purge des événements passe sur l'échéance : le brouillon reste un brouillon.
    await prisma.notificationEvent.deleteMany({
      where: { animalId: o.animalId },
    });
    expect(await state(o)).toMatchObject({ active: false, lapsed: true });

    expect(bodyOf<LostNoticeState>(await confirm(o).expect(200))).toMatchObject(
      { active: true, lapsed: false, slug },
    );
    await publicPage(slug).expect(200);
  });

  it('confirmer : propriétaire seulement, avis existant, animal non archivé', async () => {
    const o = await owner('confirme');
    const other = await owner('confirme2');
    const missing = await confirm(o).expect(409);
    expect(bodyOf<{ code: string }>(missing).code).toBe('LOST_NOTICE_MISSING');
    await publish(o, { since: today() }).expect(200);
    await request(httpServer(app))
      .post(`/users/me/animals/${o.animalId}/lost-notice/confirm`)
      .set(auth(other.token))
      .expect(403);
    await prisma.animal.update({
      where: { id: o.animalId },
      data: { archivedAt: new Date() },
    });
    await confirm(o).expect(409);
    expect(await state(o)).toMatchObject({
      active: false,
      lapsed: false,
      askStillLost: false,
      online: false,
    });
  });

  it('confirmer et supprimer l’animal en même temps : jamais d’erreur serveur ni de reste', async () => {
    for (let i = 0; i < 3; i++) {
      const o = await owner(`verrou${i}`);
      await publish(o, { since: today() }).expect(200);
      const [, removed] = await Promise.all([
        confirm(o).then((res) => expect(res.status).toBeLessThan(500)),
        request(httpServer(app))
          .delete(`/users/me/animals/${o.animalId}`)
          .set(auth(o.token)),
      ]);
      expect(removed.status).toBe(200);
      expect(await check(o)).toBeNull();
    }
  });

  it('confirmer et « retrouvé » en même temps : jamais d’échéance sans avis', async () => {
    const o = await owner('croise');
    for (let i = 0; i < 5; i++) {
      await publish(o, { since: today() }).expect(200);
      await Promise.all([
        confirm(o).then((res) => expect([200, 409]).toContain(res.status)),
        request(httpServer(app))
          .delete(`/users/me/animals/${o.animalId}/lost-notice`)
          .set(auth(o.token))
          .expect(200),
      ]);
      expect(await check(o)).toBeNull();
    }
  });

  it('l’échéance reste hors des rappels de soins et disparaît avec l’avis', async () => {
    const o = await owner('echeance');
    await publish(o, { since: today() }).expect(200);
    await publish(o, { since: today(), place: 'Gare' }).expect(200);
    expect(
      await prisma.notificationEvent.count({ where: { animalId: o.animalId } }),
    ).toBe(1);
    // Jamais `pending` : ni envoyée par le planificateur, ni cochable, ni comptée en points.
    expect((await check(o))?.status).toBe('skipped');
    await age(o, 30);
    const day = await request(httpServer(app))
      .get(`/users/me/notification-events?date=${today()}`)
      .set(auth(o.token))
      .expect(200);
    expect(JSON.stringify(day.body)).not.toContain('LostNotice');

    await prisma.$transaction((tx) => eraseLostNotice(tx, o.animalId));
    expect(await check(o)).toBeNull();
    expect(await state(o)).toMatchObject({ active: false, lapsed: false });
  });

  it('archivé, supprimé, compte supprimé, retiré : la réponse exacte d’un lien inconnu', async () => {
    const reply = async (slug: string | null) => {
      const res = await publicPage(slug);
      // Ce qui change à chaque requête, y compris pour un même lien inconnu.
      const {
        date: _date,
        'x-ratelimit-remaining': _left,
        'x-ratelimit-reset': _reset,
        'x-request-id': _id,
        ...headers
      } = res.headers as Record<string, string>;
      return {
        status: res.status,
        headers,
        body: res.text.split(String(slug)).join('SLUG'),
      };
    };
    const unknown = await reply('BBBBBBBBBBBBBBBBBBBBBBBB');
    expect(unknown.status).toBe(404);
    expect(unknown.headers['cache-control']).toBe('no-store');

    const slugs: Record<string, string | null> = {};
    const lost = async (key: string) => {
      const o = await owner(key);
      const res = await publish(o, {
        since: today(),
        contact: '06 12 34 56 78',
      }).expect(200);
      slugs[key] = bodyOf<LostNoticeState>(res).slug;
      return o;
    };
    const archived = await lost('archive');
    await prisma.animal.update({
      where: { id: archived.animalId },
      data: { archivedAt: new Date(), archiveReason: 'deceased' },
    });
    const removed = await lost('supprime');
    await request(httpServer(app))
      .delete(`/users/me/animals/${removed.animalId}`)
      .set(auth(removed.token))
      .expect(200);
    expect(await check(removed)).toBeNull();
    const account = await lost('compte');
    await request(httpServer(app))
      .delete('/users/me')
      .set(auth(account.token))
      .send({ password: 'Motdepasse-e2e-42' })
      .expect((res) => expect(res.status).toBeLessThan(300));
    expect(await prisma.user.count({ where: { id: account.id } })).toBe(0);
    const found = await lost('rentre');
    await request(httpServer(app))
      .delete(`/users/me/animals/${found.animalId}/lost-notice`)
      .set(auth(found.token))
      .expect(200);
    for (const [key, slug] of Object.entries(slugs)) {
      expect({ key, ...(await reply(slug)) }).toEqual({ key, ...unknown });
    }
  });

  it('production sans SMTP : un contact public suffit, et rien ne promet un message', async () => {
    const o = await owner('sans-smtp');
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      expect(app.get(MailService).simulated).toBe(true);
      const refused = await publish(o, { since: today() }).expect(400);
      expect(bodyOf<{ code: string }>(refused).code).toBe(
        'LOST_CONTACT_REQUIRED',
      );
      const { slug, relay, relayOffered } = bodyOf<LostNoticeState>(
        await publish(o, { since: today(), contact: '06 12 34 56 78' }).expect(
          200,
        ),
      );
      expect({ relay, relayOffered }).toEqual({
        relay: false,
        relayOffered: false,
      });
      expect(
        bodyOf<PublicAnimalProfile>(await publicPage(slug).expect(200)).lost,
      ).toMatchObject({ relay: false, contact: { kind: 'phone' } });
      await sighting(slug, { message: 'Je l’ai vu' }).expect(404);
      await age(o, 31);
      expect(await app.get(LostNoticeService).askStillLost()).toBe(0);
      expect(sendMail).not.toHaveBeenCalled();
      expect((await check(o))?.notifiedAt).toBeNull();
    } finally {
      process.env.NODE_ENV = env;
    }
  });

  it('réseau lent : la photo de la fiche peut venir après le contact', async () => {
    const o = await owner('photo');
    const photo = `data:image/webp;base64,${'A'.repeat(400)}`;
    await prisma.animal.update({
      where: { id: o.animalId },
      data: { photos: [photo] },
    });
    const { slug } = bodyOf<LostNoticeState>(
      await publish(o, { since: today(), contact: '06 12 34 56 78' }).expect(
        200,
      ),
    );
    const light = bodyOf<PublicAnimalProfile>(
      await publicPage(`${slug}?photo=0`).expect(200),
    );
    expect(light).toMatchObject({ photo: null, photoLater: true });
    expect(light.lost?.contact?.value).toBe('06 12 34 56 78');
    const full = bodyOf<PublicAnimalProfile>(
      await publicPage(slug).expect(200),
    );
    expect(full.photo).toBe(photo);
    expect(full.photoLater).toBeUndefined();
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
    // Rien n'est parti : ces essais ne comptent pas contre la personne.
    sendMail.mockResolvedValue({ sent: false, simulated: false, attempts: 3 });
    for (let i = 0; i < SIGHTING_LIMIT_PER_VISITOR; i++) {
      await sighting(second.slug, { message: 'Panne' }).expect(503);
      await sighting(second.slug, { message: '' }).expect(400);
    }
    sendMail.mockResolvedValue({ sent: true, simulated: false, attempts: 1 });
    for (let i = 0; i < SIGHTING_LIMIT_PER_VISITOR; i++) {
      await sighting(second.slug, { message: `Message ${i}` }).expect(202);
    }
    const blocked = await sighting(second.slug, { message: 'Stop' }).expect(
      429,
    );
    expect(blocked.headers['retry-after']).toBeDefined();
  });
});
