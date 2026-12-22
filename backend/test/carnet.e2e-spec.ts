/**
 * Carnet : identité, archivage, traitements, rendez-vous et reproduction tels que l'API les
 * enregistre. Prérequis : DATABASE_URL pointe vers une base migrée ET seedée.
 */
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import * as request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/create-app';
import { ErrorBody, IdBody, bodyOf } from './utils/http';

jest.setTimeout(60000);

const SPECIES_ID = 5221172;

interface AnimalBody extends IdBody {
  archivedAt: string | null;
  archiveReason: string | null;
  identificationNumber: string | null;
  allergies: string | null;
}

describe('Carnet E2E', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  let jwt: JwtService;
  const userIds: string[] = [];

  async function account(isPremium = false) {
    const user = await prisma.user.create({
      data: {
        email: `carnet-${randomUUID()}@example.test`,
        passwordHash: 'x',
        isPremium,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
    const token = jwt.sign({ sub: user.id, email: user.email });
    const call = (
      method: 'get' | 'post' | 'patch' | 'delete',
      path: string,
      body?: object,
    ) => {
      const req = request(url)
        [method](`/users/me/animals${path}`)
        .set('Authorization', `Bearer ${token}`);
      return body ? req.send(body) : req;
    };
    const animal = async (name: string) =>
      bodyOf<AnimalBody>(
        await call('post', '', { speciesId: SPECIES_ID, name }).expect(201),
      ).id;
    return { user, call, animal };
  }

  beforeAll(async () => {
    ({ app, url } = await createTestApp());
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('identité : enregistrée, relue, effaçable ; jamais sur la page publique', async () => {
    const { call, animal, user } = await account(true);
    const id = await animal('Nala');
    await call('patch', `/${id}`, {
      identificationNumber: ' 250269812345678 ',
      identificationType: 'microchip',
      sterilized: true,
      distinctiveMarks: 'Tache blanche au poitrail',
      allergies: 'Pénicilline',
    }).expect(200);

    const read = bodyOf<AnimalBody>(await call('get', `/${id}`).expect(200));
    expect(read).toMatchObject({
      identificationNumber: '250269812345678',
      identificationType: 'microchip',
      sterilized: true,
      distinctiveMarks: 'Tache blanche au poitrail',
      allergies: 'Pénicilline',
    });

    const link = bodyOf<{ slug: string }>(
      await call('patch', `/${id}/public-link`, {
        enabled: true,
        showHealth: true,
      }).expect(200),
    );
    const page = await request(url).get(`/public/animal/${link.slug}`);
    expect(page.status).toBe(200);
    expect(JSON.stringify(page.body)).not.toMatch(
      /250269812345678|microchip|Pénicilline|poitrail/,
    );

    await call('patch', `/${id}`, {
      allergies: '  ',
      sterilized: null,
    }).expect(200);
    expect(await prisma.animal.findUnique({ where: { id } })).toMatchObject({
      allergies: null,
      sterilized: null,
      userId: user.id,
    });
  });

  it('null sur un champ obligatoire : 400 lisible, jamais 500', async () => {
    const { call, animal } = await account();
    const id = await animal('Milo');
    for (const body of [{ name: null }, { photos: null }, { speciesId: null }])
      await call('patch', `/${id}`, body).expect(400);
    const med = bodyOf<IdBody>(
      await call('post', `/${id}/medications`, {
        name: 'Métacam',
        dose: '0,5',
        frequency: 'daily',
        startDate: '2026-10-01',
      }).expect(201),
    );
    for (const body of [{ name: null }, { startDate: null }, { active: null }])
      await call('patch', `/${id}/medications/${med.id}`, body).expect(400);
  });

  it('photo : un tableau vide la retire', async () => {
    const { call, animal } = await account();
    const id = await animal('Pixel');
    await call('patch', `/${id}`, {
      photos: ['https://example.test/pixel.jpg'],
    }).expect(200);
    const res = await call('patch', `/${id}`, { photos: [] }).expect(200);
    expect(bodyOf<{ photos: string[] }>(res).photos).toEqual([]);
  });

  describe('archivage', () => {
    it('libère la place gratuite, garde le carnet lisible et exportable, refuse d’y écrire', async () => {
      const { call, animal } = await account();
      const id = await animal('Ulysse');
      await call('post', `/${id}/vaccinations`, {
        name: 'Rage',
        date: '2026-01-10',
      }).expect(201);
      await call('post', '', { speciesId: SPECIES_ID, name: 'Second' }).expect(
        403,
      );

      const archived = bodyOf<AnimalBody>(
        await call('post', `/${id}/archive`, { reason: 'deceased' }).expect(
          200,
        ),
      );
      expect(archived.archiveReason).toBe('deceased');
      expect(archived.archivedAt).toEqual(expect.any(String));

      expect(
        bodyOf<unknown[]>(await call('get', `/${id}/vaccinations`).expect(200)),
      ).toHaveLength(1);
      await call('get', `/${id}/carnet/export`).expect(200);
      const refused = await call('post', `/${id}/measurements`, {
        measuredAt: '2026-01-10',
        weightKg: 4,
      }).expect(409);
      expect(bodyOf<ErrorBody>(refused).code).toBe('ANIMAL_ARCHIVED');

      // La place est libre : un autre animal entre, et la réactivation est refusée tant qu'il est là.
      const second = await animal('Second');
      const full = await call('post', `/${id}/unarchive`).expect(403);
      expect(bodyOf<ErrorBody>(full).code).toBe('ANIMAL_LIMIT');
      await call('delete', `/${second}`).expect(200);
      expect(
        bodyOf<AnimalBody>(await call('post', `/${id}/unarchive`).expect(200)),
      ).toMatchObject({ archivedAt: null, archiveReason: null });
    });

    it('réactivations simultanées : une seule passe', async () => {
      const { call, user } = await account();
      const ids = await Promise.all(
        ['Un', 'Deux', 'Trois'].map(
          async (name) =>
            (
              await prisma.animal.create({
                data: {
                  userId: user.id,
                  speciesId: SPECIES_ID,
                  name,
                  archivedAt: new Date(),
                  archiveReason: 'other',
                },
              })
            ).id,
        ),
      );
      const statuses = await Promise.all(
        ids.map(async (id) => (await call('post', `/${id}/unarchive`)).status),
      );
      expect(statuses.sort()).toEqual([200, 403, 403]);
    });

    it('motif inconnu : 400 ; animal d’un autre compte : 403', async () => {
      const owner = await account();
      const id = await owner.animal('Rio');
      await owner
        .call('post', `/${id}/archive`, { reason: 'lost' })
        .expect(400);
      const stranger = await account();
      await stranger
        .call('post', `/${id}/archive`, { reason: 'other' })
        .expect(403);
      await stranger.call('post', `/${id}/unarchive`).expect(403);
    });

    it('la page publique d’un animal archivé n’existe plus', async () => {
      const { call, animal } = await account(true);
      const id = await animal('Plume');
      const { slug } = bodyOf<{ slug: string }>(
        await call('patch', `/${id}/public-link`, { enabled: true }).expect(
          200,
        ),
      );
      await call('post', `/${id}/archive`, { reason: 'rehomed' }).expect(200);
      await request(url).get(`/public/animal/${slug}`).expect(404);
      await call('patch', `/${id}/public-link`, { enabled: true }).expect(409);
    });
  });

  it('traitement : type, rythme en mois, heures ; repris après un arrêt', async () => {
    const { call, animal } = await account();
    const id = await animal('Tango');
    const med = bodyOf<IdBody>(
      await call('post', `/${id}/medications`, {
        kind: 'dewormer',
        name: 'Milbemax',
        dose: '1',
        unit: 'comprimé',
        frequency: 'every_x_months',
        intervalCount: 3,
        times: ['19:30'],
        startDate: '2026-10-01',
        endDate: '2027-10-01',
      }).expect(201),
    );
    expect(med).toMatchObject({
      kind: 'dewormer',
      intervalCount: 3,
      intervalHours: null,
      times: ['19:30'],
    });
    await call('post', `/${id}/medications`, {
      name: 'Sans rythme',
      dose: '1',
      frequency: 'every_x_days',
      startDate: '2026-10-01',
    }).expect(400);

    const path = `/${id}/medications/${med.id}`;
    expect(
      (await call('patch', path, { active: false, endDate: '2026-12-01' }))
        .body,
    ).toMatchObject({ active: false, endDate: '2026-12-01T00:00:00.000Z' });
    expect(
      (await call('patch', path, { active: true, endDate: null })).body,
    ).toMatchObject({ active: true, endDate: null });
  });

  it('rendez-vous : rappel 2 heures avant par défaut, réglable, supprimable', async () => {
    const { call, animal } = await account();
    const id = await animal('Olaf');
    const base = { vetName: 'Dr Martin', date: '2027-03-01T09:30:00.000Z' };
    const byDefault = bodyOf<IdBody & { reminderHours: number | null }>(
      await call('post', `/${id}/vet-appointments`, base).expect(201),
    );
    expect(byDefault.reminderHours).toBe(2);
    const none = await call(
      'patch',
      `/${id}/vet-appointments/${byDefault.id}`,
      {
        reminderHours: null,
      },
    ).expect(200);
    expect(none.body).toMatchObject({ reminderHours: null });
  });

  it('reproduction : ponte sans compte, éclosion comptée, grandes pontes acceptées', async () => {
    const { call, animal } = await account(true);
    const id = await animal('Iris');
    const path = `/${id}/breeding`;
    await call('post', path, {
      eventType: 'laying',
      date: '2026-04-01',
    }).expect(201);
    await call('post', path, {
      eventType: 'laying',
      date: '2026-04-02',
      offspringCount: 3500,
    }).expect(201);
    await call('post', path, {
      eventType: 'hatching',
      date: '2026-05-20',
    }).expect(400);
  });

  it('export : la reproduction y figure', async () => {
    const { call, animal } = await account(true);
    const id = await animal('Cora');
    await call('post', `/${id}/breeding`, {
      eventType: 'heat',
      date: '2026-04-01',
    }).expect(201);
    const res = await call('get', `/${id}/carnet/export`).expect(200);
    const payload = (
      typeof res.body === 'object' && Object.keys(res.body as object).length
        ? res.body
        : JSON.parse(res.text)
    ) as { sections: { breedingRecords: unknown[] } };
    expect(payload.sections.breedingRecords).toHaveLength(1);
  });
});
