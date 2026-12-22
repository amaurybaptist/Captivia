/**
 * Écritures simultanées dans un carnet : aucune règle contournée, aucun 500, aucun interblocage.
 * Prérequis : base migrée ET seedée.
 */
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import * as request from 'supertest';
import { AccountService } from '../src/account/account.service';
import { AnimalsService } from '../src/animals/animals.service';
import { DeviceTokensService } from '../src/notifications/device-tokens.service';
import { GradeService } from '../src/grade/grade.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/create-app';

jest.setTimeout(60000);

const SPECIES_ID = 5221172;
const PASSWORD = 'Mot2passe-solide!';

describe('Carnet, écritures simultanées (E2E)', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  let passwordHash: string;
  const userIds: string[] = [];

  const account = async () => {
    const user = await prisma.user.create({
      data: {
        email: `simultane-${randomUUID()}@example.test`,
        passwordHash,
        isPremium: true,
      },
    });
    userIds.push(user.id);
    const token = app.get(JwtService).sign({ sub: user.id, email: user.email });
    const send = (
      method: 'post' | 'patch' | 'delete',
      path: string,
      body?: object,
    ) =>
      request(url)
        [method](`/users/me/animals${path}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body);
    const animal = () =>
      prisma.animal
        .create({
          data: { userId: user.id, speciesId: SPECIES_ID, name: 'Pixel' },
        })
        .then(({ id }) => id);
    return { userId: user.id, send, animal };
  };

  beforeAll(async () => {
    ({ app, url } = await createTestApp());
    prisma = app.get(PrismaService);
    passwordHash = await bcrypt.hash(PASSWORD, 4);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('supprimer le compte pendant qu’une fiche se modifie aboutit toujours', async () => {
    const accounts = app.get(AccountService);
    const animals = app.get(AnimalsService);
    for (let round = 0; round < 12; round++) {
      const { userId, animal } = await account();
      const ids = await Promise.all(Array.from({ length: 5 }, animal));
      const edits = ids.flatMap((id, i) =>
        [0, 1, 2].map(async (k) => {
          await new Promise((resolve) => setTimeout(resolve, (i + k * 5) * 2));
          return animals.update(id, userId, { sex: 'male' }).then(
            () => 200,
            (error: { status?: number }) => error.status ?? 500,
          );
        }),
      );
      await accounts.deleteAccount(userId, PASSWORD);
      for (const status of await Promise.all(edits)) {
        expect([200, 403, 404]).toContain(status);
      }
      expect(await prisma.user.count({ where: { id: userId } })).toBe(0);
    }
  });

  it('supprimer le compte pendant que des soins sont notés faits aboutit toujours', async () => {
    const accounts = app.get(AccountService);
    const grades = app.get(GradeService);
    for (let round = 0; round < 10; round++) {
      const { userId, animal } = await account();
      const animalId = await animal();
      const routine = await prisma.routine.create({
        data: {
          animalId,
          type: 'nourrissage',
          frequency: 'daily',
          schedule: {},
        },
      });
      const events = await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          prisma.notificationEvent.create({
            data: {
              userId,
              animalId,
              routineId: routine.id,
              type: 'routine',
              label: `Repas ${i}`,
              scheduledAt: new Date(Date.now() - i * 60_000),
            },
          }),
        ),
      );
      const done = events.map((event) =>
        grades.setEventStatus(userId, event.id, 'done').then(
          () => 'ok',
          (error: { message?: string }) => error.message ?? 'erreur',
        ),
      );
      await accounts.deleteAccount(userId, PASSWORD);
      for (const result of await Promise.all(done)) {
        expect(result).not.toMatch(/deadlock/i);
      }
    }
  });

  it('supprimer le compte pendant que l’app réinscrit son appareil aboutit toujours', async () => {
    const accounts = app.get(AccountService);
    const devices = app.get(DeviceTokensService);
    for (let round = 0; round < 8; round++) {
      const { userId } = await account();
      const token = (i: number) => `carnet-${userId}-${i}`.padEnd(120, 'x');
      const register = (i: number) =>
        devices.register(userId, { token: token(i % 3), platform: 'ios' }).then(
          () => 'ok',
          (error: { message?: string }) => error.message ?? 'erreur',
        );
      await register(0);
      const pending: Promise<string>[] = [];
      const feed = (async () => {
        for (let i = 0; i < 10; i++) {
          pending.push(register(i));
          await new Promise((resolve) => setTimeout(resolve, 4));
        }
      })();
      await accounts.deleteAccount(userId, PASSWORD);
      await feed;
      for (const result of await Promise.all(pending)) {
        expect(result).not.toMatch(/deadlock/i);
      }
    }
  });

  it('deux dates d’un traitement changées en même temps : la fin ne précède jamais le début', async () => {
    const { send, animal } = await account();
    const id = await animal();
    for (let round = 0; round < 8; round++) {
      const { id: medicationId } = await prisma.medication.create({
        data: {
          animalId: id,
          name: 'Traitement',
          dose: '1',
          frequency: 'daily',
          startDate: new Date('2026-10-01'),
          endDate: new Date('2026-11-01'),
        },
      });
      const path = `/${id}/medications/${medicationId}`;
      const statuses = await Promise.all([
        send('patch', path, { startDate: '2026-10-25' }).then((r) => r.status),
        send('patch', path, { endDate: '2026-10-10' }).then((r) => r.status),
      ]);
      expect(statuses.sort()).toEqual([200, 400]);
    }
  });

  it('une mesure garde un poids ou une taille, même vidée des deux côtés à la fois', async () => {
    const { send, animal } = await account();
    const id = await animal();
    for (let round = 0; round < 8; round++) {
      const measurement = await prisma.animalMeasurement.create({
        data: {
          animalId: id,
          weightKg: 1,
          heightCm: 10,
          measuredAt: new Date('2026-10-01'),
        },
      });
      const path = `/${id}/measurements/${measurement.id}`;
      const statuses = await Promise.all([
        send('patch', path, { weightKg: null }).then((r) => r.status),
        send('patch', path, { heightCm: null }).then((r) => r.status),
      ]);
      expect(statuses.sort()).toEqual([200, 400]);
    }
  });

  it('une naissance garde son nombre de petits, même modifiée des deux côtés à la fois', async () => {
    const { send, animal } = await account();
    const id = await animal();
    for (let round = 0; round < 8; round++) {
      const record = await prisma.breedingRecord.create({
        data: {
          animalId: id,
          eventType: 'laying',
          offspringCount: 3,
          date: new Date('2026-10-01'),
        },
      });
      const path = `/${id}/breeding/${record.id}`;
      const statuses = await Promise.all([
        send('patch', path, { eventType: 'birth' }).then((r) => r.status),
        send('patch', path, { offspringCount: null }).then((r) => r.status),
      ]);
      expect(statuses.sort()).toEqual([200, 400]);
    }
  });

  it('modifier une fiche qu’on supprime au même moment : 200 ou 404, jamais une panne', async () => {
    const { send, animal } = await account();
    const id = await animal();
    const day = new Date('2026-10-01');
    const create = {
      vaccinations: () =>
        prisma.vaccination.create({
          data: { animalId: id, name: 'Rage', date: day },
        }),
      measurements: () =>
        prisma.animalMeasurement.create({
          data: { animalId: id, weightKg: 1, measuredAt: day },
        }),
      breeding: () =>
        prisma.breedingRecord.create({
          data: { animalId: id, eventType: 'heat', date: day },
        }),
    };
    for (const [section, add] of Object.entries(create)) {
      for (let round = 0; round < 8; round++) {
        const path = `/${id}/${section}/${(await add()).id}`;
        const [edited, removed] = await Promise.all([
          send('patch', path, { notes: 'x' }).then((r) => r.status),
          send('delete', path).then((r) => r.status),
        ]);
        expect([200, 404]).toContain(edited);
        expect(removed).toBe(200);
      }
    }
    for (let round = 0; round < 8; round++) {
      const gone = await animal();
      const [archived] = await Promise.all([
        send('post', `/${gone}/archive`, { reason: 'other' }),
        send('delete', `/${gone}`),
      ]);
      expect([200, 404]).toContain(archived.status);
    }
  });

  it('double suppression : 200 puis 404, jamais une panne', async () => {
    const { send, animal } = await account();
    for (let round = 0; round < 6; round++) {
      const id = await animal();
      const measurement = await prisma.animalMeasurement.create({
        data: { animalId: id, weightKg: 1, measuredAt: new Date('2026-10-01') },
      });
      const twice = (path: string) =>
        Promise.all([
          send('delete', path).then((r) => r.status),
          send('delete', path).then((r) => r.status),
        ]);
      expect(await twice(`/${id}/measurements/${measurement.id}`)).toEqual(
        expect.arrayContaining([200, 404]),
      );
      expect(await twice(`/${id}`)).toEqual(expect.arrayContaining([200, 404]));
    }
  });

  it('archiver et réactiver en même temps : la date et le motif disent la même chose', async () => {
    const { send, animal } = await account();
    const id = await animal();
    for (let round = 0; round < 10; round++) {
      await prisma.animal.update({
        where: { id },
        data: { archivedAt: new Date(), archiveReason: 'other' },
      });
      await Promise.all([
        send('post', `/${id}/archive`, { reason: 'deceased' }),
        send('post', `/${id}/unarchive`),
      ]);
      const after = await prisma.animal.findUniqueOrThrow({ where: { id } });
      expect(after.archiveReason === null).toBe(after.archivedAt === null);
    }
  });

  it('valeurs que la base ne sait pas garder : nettoyées ou refusées, jamais une panne', async () => {
    const { send, animal } = await account();
    const id = await animal();
    const res = await send('patch', `/${id}`, {
      name: 'Pi\u0000xel',
      allergies: 'Poulet\ud800',
      identificationNumber: '250',
      identificationType: 'microchip',
    }).expect(200);
    expect(res.body).toMatchObject({ name: 'Pixel', allergies: 'Poulet' });
    await send('patch', `/${id}`, { speciesId: 99999999999 }).expect(400);
    // Le type part avec le numéro.
    const cleared = await send('patch', `/${id}`, {
      identificationNumber: null,
    }).expect(200);
    expect(cleared.body).toMatchObject({
      identificationNumber: null,
      identificationType: null,
    });
  });
});
