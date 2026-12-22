/**
 * Import d'un carnet exporté : aller-retour complet, limite d'animaux, fichier abîmé ou fabriqué.
 * Prérequis : DATABASE_URL pointe vers une base migrée ET seedée.
 */
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import * as request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/create-app';
import { ErrorBody, bodyOf } from './utils/http';

jest.setTimeout(60000);

const SPECIES_ID = 5221172;
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

type Rows = Record<string, unknown>[];
interface Carnet {
  format?: string;
  version?: number;
  animal: Record<string, unknown>;
  sections: Record<string, Rows>;
}
interface Imported {
  animal: { id: string };
  sections: Record<string, { kept: number; skipped: number }>;
}

describe('Import d’un carnet (E2E)', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  let jwt: JwtService;
  const userIds: string[] = [];

  async function account(
    data: { isPremium?: boolean; isGuest?: boolean } = {},
  ) {
    const user = await prisma.user.create({
      data: {
        ...data,
        ...(data.isGuest
          ? {}
          : {
              email: `import-${randomUUID()}@example.test`,
              passwordHash: 'x',
              emailVerifiedAt: new Date(),
            }),
      },
    });
    userIds.push(user.id);
    const token = jwt.sign({ sub: user.id, email: user.email });
    const call = (method: 'get' | 'post', path: string, body?: object) => {
      const req = request(url)
        [method](`/users/me/animals${path}`)
        .set('Authorization', `Bearer ${token}`);
      return body ? req.send(body) : req;
    };
    const carnet = async (id: string) =>
      bodyOf<Carnet>(await call('get', `/${id}/carnet/export`).expect(200));
    return { user, call, carnet };
  }

  /** Un animal avec une entrée au moins dans chaque rubrique, et ce qui ne doit pas suivre. */
  async function filled(userId: string) {
    const day = (text: string) => new Date(`${text}T00:00:00.000Z`);
    return prisma.animal.create({
      data: {
        userId,
        speciesId: SPECIES_ID,
        name: 'Rango',
        birthDate: day('2020-05-04'),
        sex: 'male',
        photos: [PIXEL],
        notes: 'Mange le soir.\nCraint le bruit.',
        identificationNumber: '250269812345678',
        identificationType: 'microchip',
        sterilized: true,
        allergies: 'Pénicilline',
        distinctiveMarks: 'Tache sur la queue',
        groupName: 'Salon',
        publicSlug: `rango-${randomUUID().slice(0, 8)}`,
        publicEnabled: true,
        lostSince: day('2026-01-01'),
        lostContact: '06 00 00 00 00',
        healthRecords: {
          create: {
            type: 'surgery',
            title: 'Stérilisation',
            date: day('2021-02-01'),
            details: { clinique: 'Centre' },
          },
        },
        measurements: {
          create: [
            { weightKg: 0.06, measuredAt: day('2026-02-01') },
            { heightCm: 20, measuredAt: day('2026-03-01'), notes: 'Mue' },
          ],
        },
        vaccinations: {
          create: {
            name: 'Rage',
            date: day('2026-02-01'),
            nextDueDate: day('2027-02-01'),
            batchNumber: 'L1',
          },
        },
        medications: {
          create: {
            name: 'Vermifuge',
            dose: '1',
            unit: 'ml',
            kind: 'dewormer',
            frequency: 'every_x_months',
            intervalCount: 3,
            times: ['09:00'],
            startDate: day('2026-02-01'),
            active: false,
          },
        },
        vetAppointments: {
          create: {
            vetName: 'Dr Lune',
            date: new Date('2026-03-01T09:30:00.000Z'),
            status: 'done',
            reminderDays: [],
            reminderHours: null,
          },
        },
        breedingRecords: {
          create: {
            eventType: 'hatching',
            date: day('2026-04-01'),
            offspringCount: 0,
          },
        },
        routines: {
          create: {
            type: 'nourrissage',
            frequency: 'weekly',
            schedule: { time: '19:30', weekDay: 2 },
            active: false,
          },
        },
        environmentReadings: {
          create: {
            takenAt: new Date('2026-05-01T08:00:00.000Z'),
            hotspotC: 32.5,
            humidity: 40,
          },
        },
        history: {
          create: {
            type: 'nourrissage',
            note: '3 grillons',
            doneAt: new Date('2026-05-02T18:00:00.000Z'),
          },
        },
      },
    });
  }

  /** Le contenu d'un carnet, sans ce qui change forcément d'une copie à l'autre. */
  const comparable = (carnet: Carnet) => {
    const strip = (row: Record<string, unknown>) => {
      const copy = { ...row };
      // `history` et `routines` de l'animal répètent des rubriques.
      for (const key of [
        'id',
        'animalId',
        'createdAt',
        'updatedAt',
        'history',
        'routines',
      ])
        delete copy[key];
      return copy;
    };
    return {
      animal: strip(carnet.animal),
      sections: Object.fromEntries(
        Object.entries(carnet.sections).map(([name, rows]) => [
          name,
          rows.map(strip),
        ]),
      ),
    };
  };

  beforeAll(async () => {
    ({ app, url } = await createTestApp());
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService);
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('aller-retour : le nouveau propriétaire retrouve tout le carnet, rien de l’ancien compte', async () => {
    const seller = await account();
    const buyer = await account();
    const original = await filled(seller.user.id);
    const file = await seller.carnet(original.id);
    const text = JSON.stringify(file);
    expect(file).toMatchObject({ format: 'captivia-carnet', version: 1 });
    for (const secret of [
      seller.user.id,
      original.publicSlug!,
      '06 00 00 00 00',
    ])
      expect(text).not.toContain(secret);

    const preview = await buyer
      .call('post', '/import/preview', { carnet: file })
      .expect(200);
    expect(preview.body).toMatchObject({
      animal: { name: 'Rango', speciesId: SPECIES_ID, hasPhoto: true },
      sections: { measurements: { kept: 2, skipped: 0 } },
    });
    expect(
      await prisma.animal.count({ where: { userId: buyer.user.id } }),
    ).toBe(0);

    const res = await buyer.call('post', '/import', { carnet: file });
    expect(res.status).toBe(201);
    const { animal, sections } = bodyOf<Imported>(res);
    expect(animal.id).not.toBe(original.id);
    for (const [name, count] of Object.entries(sections))
      expect([name, count.skipped, count.kept > 0]).toEqual([name, 0, true]);

    const copy = await buyer.carnet(animal.id);
    expect(comparable(copy)).toEqual(comparable(file));
    const row = await prisma.animal.findUniqueOrThrow({
      where: { id: animal.id },
    });
    expect(row).toMatchObject({
      userId: buyer.user.id,
      publicEnabled: false,
      lostSince: null,
      lostContact: null,
    });
    // L'original n'a pas bougé.
    expect(await prisma.animal.count({ where: { id: original.id } })).toBe(1);
  });

  it('même limite qu’à la création, et rien d’écrit à moitié', async () => {
    const owner = await account();
    const id = (await filled(owner.user.id)).id;
    const file = await owner.carnet(id);
    const full = await owner.call('post', '/import', { carnet: file });
    expect([full.status, bodyOf<ErrorBody>(full).code]).toEqual([
      403,
      'ANIMAL_LIMIT',
    ]);
    expect(
      await prisma.animal.count({ where: { userId: owner.user.id } }),
    ).toBe(1);

    const guest = await account({ isGuest: true });
    await guest.call('post', '/import', { carnet: file }).expect(201);
    await guest.call('post', '/import', { carnet: file }).expect(403);
  });

  it('entrées abîmées : comptées et laissées de côté, le reste est repris', async () => {
    const owner = await account();
    const file: Carnet = {
      animal: {
        id: randomUUID(),
        userId: 'quelqu’un d’autre',
        name: '  Nala\u202e\u0007 ',
        speciesId: SPECIES_ID,
        birthDate: '2199-01-01T00:00:00.000Z',
        sex: 'dragon',
        photos: ['https://traceur.example/p.png', 'data:text/html;base64,AAAA'],
        notes: '<script>alert(1)</script>\u2066',
        identificationNumber: 'ABC',
        identificationType: 'tatouage inconnu',
        fatherId: randomUUID(),
      },
      sections: {
        measurements: [
          { weightKg: 4, measuredAt: '2026-02-01T00:00:00.000Z' },
          { weightKg: -4, measuredAt: '2026-02-01T00:00:00.000Z' },
          { measuredAt: '2026-02-01T00:00:00.000Z' },
          'texte' as unknown as Record<string, unknown>,
        ],
        medications: [
          {
            name: 'Fin avant début',
            dose: '1',
            frequency: 'daily',
            startDate: '2026-02-02',
            endDate: '2026-02-01',
          },
        ],
        routines: [
          { type: 'brossage', frequency: 'daily', schedule: { time: '25:00' } },
        ],
        actionLogs: [{ type: 'brossage', doneAt: '2199-01-01T00:00:00.000Z' }],
        inconnue: [{ a: 1 }],
      },
    };
    const res = await owner.call('post', '/import', { carnet: file });
    expect(res.status).toBe(201);
    const { animal, sections } = bodyOf<Imported>(res);
    expect(sections).toMatchObject({
      measurements: { kept: 1, skipped: 3 },
      medications: { kept: 0, skipped: 1 },
      routines: { kept: 0, skipped: 1 },
      actionLogs: { kept: 0, skipped: 1 },
    });
    expect(
      await prisma.animal.findUniqueOrThrow({ where: { id: animal.id } }),
    ).toMatchObject({
      userId: owner.user.id,
      name: 'Nala',
      birthDate: null,
      sex: null,
      photos: [],
      notes: '<script>alert(1)</script>',
      identificationNumber: 'ABC',
      identificationType: null,
      fatherId: null,
    });
  });

  it('autre fichier, version plus récente, rubrique démesurée : refusés avec un code', async () => {
    const owner = await account();
    const animal = { name: 'Nala', speciesId: SPECIES_ID };
    const ok = { animal, sections: {} };
    const cases: [object, string][] = [
      [{ hello: 'world' }, 'CARNET_IMPORT_FORMAT'],
      [{ ...ok, format: 'autre-chose' }, 'CARNET_IMPORT_FORMAT'],
      [{ ...ok, version: '1' }, 'CARNET_IMPORT_FORMAT'],
      [{ ...ok, version: 2 }, 'CARNET_IMPORT_VERSION'],
      [{ animal: { name: 'Nala' }, sections: {} }, 'CARNET_IMPORT_FORMAT'],
      [{ animal, sections: { routines: 'non' } }, 'CARNET_IMPORT_FORMAT'],
      [
        { animal, sections: { routines: Array(2001).fill({}) } },
        'CARNET_IMPORT_TOO_LARGE',
      ],
    ];
    for (const [carnet, code] of cases) {
      for (const path of ['/import/preview', '/import']) {
        const res = await owner.call('post', path, { carnet });
        expect([res.status, bodyOf<ErrorBody>(res).code]).toEqual([400, code]);
      }
    }
    await owner.call('post', '/import', { carnet: 'texte' }).expect(400);
    // Des milliers de niveaux imbriqués : refusés sans épuiser la pile (texte brut, comme un fichier).
    const deep = `${'['.repeat(5000)}${']'.repeat(5000)}`;
    await owner
      .call('post', '/import/preview')
      .set('Content-Type', 'application/json')
      .send(
        `{"carnet":{"animal":${JSON.stringify(animal)},"sections":{"routines":${deep}}}}`,
      )
      .expect(400);
    await request(url)
      .post('/users/me/animals/import')
      .send({ carnet: ok })
      .expect(401);
    expect(
      await prisma.animal.count({ where: { userId: owner.user.id } }),
    ).toBe(0);
  });
});
