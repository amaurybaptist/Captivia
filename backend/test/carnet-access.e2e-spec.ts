/**
 * Accès au carnet : pour CHAQUE route, la réponse donnée à un inconnu, à un autre compte, à un
 * invité et sur un animal archivé ; puis la limite gratuite quand l'offre change ou que deux
 * demandes arrivent ensemble. Prérequis : DATABASE_URL pointe vers une base migrée ET seedée.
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
type Method = 'get' | 'post' | 'patch' | 'delete';

/** Rubriques du carnet : de quoi créer puis modifier une entrée valable. */
const SECTIONS = {
  'health-records': {
    create: {
      type: 'surgery',
      title: 'Opération discrète',
      date: '2026-02-01',
    },
    update: { title: 'Corrigé' },
  },
  medications: {
    create: {
      name: 'Traitement discret',
      dose: '1',
      frequency: 'daily',
      startDate: '2026-02-01',
    },
    update: { dose: '2' },
  },
  vaccinations: {
    create: { name: 'Rage', date: '2026-02-01' },
    update: { vetName: 'Dr Corrigé' },
  },
  'vet-appointments': {
    create: { vetName: 'Dr Discret', date: '2027-02-01T09:00:00.000Z' },
    update: { reason: 'Corrigé' },
  },
  measurements: {
    create: { weightKg: 4.2, measuredAt: '2026-02-01' },
    update: { weightKg: 4.3 },
  },
  breeding: {
    create: { eventType: 'heat', date: '2026-02-01' },
    update: { notes: 'Corrigé' },
  },
} as const;
type Section = keyof typeof SECTIONS;
const SECTION_NAMES = Object.keys(SECTIONS) as Section[];

describe('Carnet — accès et limite d’animaux (E2E)', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  let jwt: JwtService;
  const userIds: string[] = [];

  async function account({ isPremium = false, isGuest = false } = {}) {
    const user = await prisma.user.create({
      data: {
        isGuest,
        isPremium,
        ...(isGuest
          ? {}
          : {
              email: `acces-${randomUUID()}@example.test`,
              passwordHash: 'x',
              emailVerifiedAt: new Date(),
            }),
      },
    });
    userIds.push(user.id);
    const token = jwt.sign({ sub: user.id, email: user.email });
    const call = (method: Method, path: string, body?: object) => {
      const req = request(url)
        [method](`/users/me/animals${path}`)
        .set('Authorization', `Bearer ${token}`);
      return body ? req.send(body) : req;
    };
    const animal = async (name = 'Nala') =>
      bodyOf<IdBody>(
        await call('post', '', { speciesId: SPECIES_ID, name }).expect(201),
      ).id;
    return { user, call, animal };
  }
  type Account = Awaited<ReturnType<typeof account>>;

  /** Un carnet complet : une entrée par rubrique. */
  async function filledAnimal(owner: Account) {
    const id = await owner.animal();
    await owner
      .call('patch', `/${id}`, {
        identificationNumber: '250269812345678',
        identificationType: 'microchip',
        allergies: 'Pénicilline',
      })
      .expect(200);
    const entries = {} as Record<Section, string>;
    for (const section of SECTION_NAMES) {
      entries[section] = bodyOf<IdBody>(
        await owner
          .call('post', `/${id}/${section}`, SECTIONS[section].create)
          .expect(201),
      ).id;
    }
    return { id, entries };
  }

  /** Toutes les routes portant sur un animal, avec un corps valable. */
  function routes(id: string, entries: Record<Section, string>) {
    const reads: [Method, string][] = [
      ['get', `/${id}`],
      ['get', `/${id}/offspring`],
      ['get', `/${id}/public-link`],
      ['get', `/${id}/carnet/export`],
    ];
    const sheet: [Method, string, object?][] = [
      ['patch', `/${id}`, { name: 'Volé' }],
      ['patch', `/${id}/public-link`, { enabled: true }],
      ['post', `/${id}/public-link/regenerate`],
      ['post', `/${id}/archive`, { reason: 'other' }],
      ['post', `/${id}/unarchive`],
      ['delete', `/${id}`],
    ];
    const writes: [Method, string, object?][] = [];
    for (const section of SECTION_NAMES) {
      const { create, update } = SECTIONS[section];
      reads.push(['get', `/${id}/${section}`]);
      writes.push(
        ['post', `/${id}/${section}`, create],
        ['patch', `/${id}/${section}/${entries[section]}`, update],
        ['delete', `/${id}/${section}/${entries[section]}`],
      );
    }
    return { reads, sheet, writes };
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

  it('chaque route du carnet refuse un inconnu (401) et un autre compte (403), sans rien changer ni révéler', async () => {
    const owner = await account({ isPremium: true });
    const { id, entries } = await filledAnimal(owner);
    const before = await owner.call('get', `/${id}/carnet/export`);
    const { reads, sheet, writes } = routes(id, entries);
    const strangers = [
      await account({ isPremium: true }),
      await account(),
      await account({ isGuest: true }),
    ];

    for (const [method, path, body] of [...reads, ...sheet, ...writes]) {
      const anonymous = request(url)[method](`/users/me/animals${path}`);
      const refused = await (body ? anonymous.send(body) : anonymous);
      expect([method, path, refused.status]).toEqual([method, path, 401]);
      for (const stranger of strangers) {
        const res = await stranger.call(method, path, body);
        expect([method, path, res.status]).toEqual([method, path, 403]);
        expect(res.text).not.toMatch(/Nala|250269812345678|Pénicilline/);
      }
    }

    const after = await owner.call('get', `/${id}/carnet/export`);
    const content = (res: { text: string }) => {
      const { animal, sections } = JSON.parse(res.text) as Record<
        string,
        object
      >;
      return { animal, sections };
    };
    expect(content(after)).toEqual(content(before));
  });

  it('une entrée ne s’atteint pas par un autre animal du même compte, ni depuis le sien', async () => {
    const owner = await account({ isPremium: true });
    const { entries } = await filledAnimal(owner);
    const other = await owner.animal('Autre');
    const stranger = await account({ isPremium: true });
    const own = await stranger.animal('Le sien');
    for (const section of SECTION_NAMES) {
      const { update } = SECTIONS[section];
      for (const [who, animalId] of [
        [owner, other],
        [stranger, own],
      ] as const) {
        const path = `/${animalId}/${section}/${entries[section]}`;
        await who.call('patch', path, update).expect(404);
        await who.call('delete', path).expect(404);
      }
    }
  });

  it('fin de Premium : tout reste lisible, exportable et supprimable, seuls les ajouts Premium s’arrêtent', async () => {
    const owner = await account({ isPremium: true });
    const first = await filledAnimal(owner);
    const second = await filledAnimal(owner);
    await prisma.user.update({
      where: { id: owner.user.id },
      data: { isPremium: false },
    });

    for (const { id, entries } of [first, second]) {
      const list = await owner.call('get', `/${id}/breeding`).expect(200);
      expect(JSON.stringify(list.body)).toContain(entries.breeding);
      const file = await owner.call('get', `/${id}/carnet/export`).expect(200);
      expect(JSON.stringify(file.body)).toContain(entries.breeding);
      for (const section of SECTION_NAMES) {
        const premium = section === 'breeding';
        const created = await owner.call(
          'post',
          `/${id}/${section}`,
          SECTIONS[section].create,
        );
        expect([section, created.status]).toEqual([
          section,
          premium ? 403 : 201,
        ]);
        const updated = await owner.call(
          'patch',
          `/${id}/${section}/${entries[section]}`,
          SECTIONS[section].update,
        );
        expect([section, updated.status]).toEqual([
          section,
          premium ? 403 : 200,
        ]);
        if (premium)
          expect(bodyOf<ErrorBody>(updated).code).toBe('PREMIUM_REQUIRED');
        const removed = await owner.call(
          'delete',
          `/${id}/${section}/${entries[section]}`,
        );
        expect([section, removed.status < 300]).toEqual([section, true]);
      }
    }
    const third = await owner
      .call('post', '', { speciesId: SPECIES_ID, name: 'Troisième' })
      .expect(403);
    expect(bodyOf<ErrorBody>(third).code).toBe('ANIMAL_LIMIT');
  });

  it('invité : un carnet complet sur son animal, ni page publique ni second animal', async () => {
    const guest = await account({ isGuest: true });
    const id = await guest.animal();
    for (const section of SECTION_NAMES) {
      const expected = section === 'breeding' ? 403 : 201;
      await guest
        .call('post', `/${id}/${section}`, SECTIONS[section].create)
        .expect(expected);
    }
    const link = await guest
      .call('patch', `/${id}/public-link`, { enabled: true })
      .expect(403);
    expect(bodyOf<ErrorBody>(link).code).toBe('GUEST_ACCOUNT');
    const second = await guest
      .call('post', '', { speciesId: SPECIES_ID, name: 'Second' })
      .expect(403);
    expect(bodyOf<ErrorBody>(second).code).toBe('ANIMAL_LIMIT');
  });

  it('animal archivé : tout se lit et s’exporte, aucune rubrique ne s’écrit ni ne s’efface', async () => {
    const owner = await account({ isPremium: true });
    const { id, entries } = await filledAnimal(owner);
    await owner
      .call('post', `/${id}/archive`, { reason: 'deceased' })
      .expect(200);
    const { reads, writes } = routes(id, entries);
    for (const [method, path] of reads) {
      const res = await owner.call(method, path);
      expect([method, path, res.status]).toEqual([method, path, 200]);
    }
    for (const [method, path, body] of writes) {
      const res = await owner.call(method, path, body);
      expect([method, path, res.status, bodyOf<ErrorBody>(res).code]).toEqual([
        method,
        path,
        409,
        'ANIMAL_ARCHIVED',
      ]);
    }
    // Sa page publique ne se prépare pas, elle se coupe.
    for (const [method, path, body] of [
      ['patch', `/${id}/public-link`, { showHealth: true }],
      ['post', `/${id}/public-link/regenerate`, undefined],
    ] as [Method, string, object?][]) {
      await owner.call(method, path, body).expect(409);
    }
    await owner
      .call('patch', `/${id}/public-link`, { enabled: false })
      .expect(200);
    // L'identité se corrige encore (une photo, un nom mal écrit).
    await owner.call('patch', `/${id}`, { notes: 'Un bon chien' }).expect(200);
  });

  it('page publique : ni numéro, ni allergies, ni note, ni traitement, quel que soit le réglage', async () => {
    const owner = await account({ isPremium: true });
    const { id } = await filledAnimal(owner);
    await owner
      .call('patch', `/${id}`, {
        distinctiveMarks: 'Tache au poitrail',
        notes: 'Clé sous le pot',
        sterilized: true,
        groupName: 'Chambre',
      })
      .expect(200);
    for (const showHealth of [false, true]) {
      const { slug } = bodyOf<{ slug: string }>(
        await owner
          .call('patch', `/${id}/public-link`, { enabled: true, showHealth })
          .expect(200),
      );
      const page = await request(url).get(`/public/animal/${slug}`).expect(200);
      // Liste blanche : une colonne ajoutée à la page publique doit être décidée, pas subie.
      expect(Object.keys(page.body as object).sort()).toEqual(
        [
          'name',
          'species',
          'sex',
          'birthYear',
          'photo',
          ...(showHealth ? ['vaccinations'] : []),
        ].sort(),
      );
      expect(page.text).not.toMatch(
        /250269812345678|microchip|Pénicilline|poitrail|pot|Chambre|discret|sterilized|allerg|identif/i,
      );
    }
  });

  describe('limite gratuite : le serveur décide', () => {
    it('deux appuis simultanés sur « réactiver » : les deux répondent, la fiche est active une fois', async () => {
      const owner = await account();
      const id = await owner.animal();
      await owner
        .call('post', `/${id}/archive`, { reason: 'other' })
        .expect(200);
      const answers = await Promise.all(
        [1, 2, 3].map(() => owner.call('post', `/${id}/unarchive`)),
      );
      expect(answers.map((res) => res.status)).toEqual([200, 200, 200]);
      expect(answers.map((res) => bodyOf<IdBody>(res))).toEqual(
        answers.map(() => ({ id, archivedAt: null, archiveReason: null })),
      );
    });

    it('création et réactivation en même temps : une seule place, un seul gagnant', async () => {
      for (let round = 0; round < 5; round++) {
        const owner = await account();
        const id = await owner.animal();
        await owner
          .call('post', `/${id}/archive`, { reason: 'other' })
          .expect(200);
        const [created, reactivated] = await Promise.all([
          owner.call('post', '', { speciesId: SPECIES_ID, name: 'Second' }),
          owner.call('post', `/${id}/unarchive`),
        ]);
        expect(
          [created.status < 300, reactivated.status < 300].filter(Boolean),
        ).toHaveLength(1);
        expect(
          await prisma.animal.count({
            where: { userId: owner.user.id, archivedAt: null },
          }),
        ).toBe(1);
      }
    });

    it('fin de Premium : rien n’est perdu ni bloqué, mais plus aucune place nouvelle', async () => {
      const owner = await account({ isPremium: true });
      const [first, second, third] = [
        await owner.animal('Un'),
        await owner.animal('Deux'),
        await owner.animal('Trois'),
      ];
      await owner
        .call('post', `/${third}/archive`, { reason: 'rehomed' })
        .expect(200);
      await prisma.user.update({
        where: { id: owner.user.id },
        data: { isPremium: false },
      });

      for (const id of [first, second])
        await owner
          .call('post', `/${id}/measurements`, SECTIONS.measurements.create)
          .expect(201);
      await owner.call('get', `/${third}/carnet/export`).expect(200);
      const refusal = async (path: string, body?: object) =>
        bodyOf<ErrorBody>(await owner.call('post', path, body).expect(403))
          .code;
      expect(await refusal('', { speciesId: SPECIES_ID, name: 'Quatre' })).toBe(
        'ANIMAL_LIMIT',
      );
      expect(await refusal(`/${third}/unarchive`)).toBe('ANIMAL_LIMIT');
      // Un seul archivé ne suffit pas : il reste un animal actif, la place gratuite est prise.
      await owner
        .call('post', `/${first}/archive`, { reason: 'other' })
        .expect(200);
      expect(await refusal(`/${third}/unarchive`)).toBe('ANIMAL_LIMIT');
      await owner
        .call('post', `/${second}/archive`, { reason: 'other' })
        .expect(200);
      await owner.call('post', `/${third}/unarchive`).expect(200);
      expect(await refusal(`/${first}/unarchive`)).toBe('ANIMAL_LIMIT');

      await prisma.user.update({
        where: { id: owner.user.id },
        data: { isPremium: true },
      });
      await owner.call('post', `/${first}/unarchive`).expect(200);
    });

    it('un type d’identification sans numéro n’est pas gardé ; les détails libres sont nettoyés', async () => {
      const owner = await account();
      const id = await owner.animal();
      const typed = await owner
        .call('patch', `/${id}`, { identificationType: 'tattoo' })
        .expect(200);
      expect(typed.body).toMatchObject({
        identificationType: null,
        identificationNumber: null,
      });
      await owner
        .call('patch', `/${id}`, {
          identificationNumber: 'ABC123',
          identificationType: 'tattoo',
        })
        .expect(200);
      const changed = await owner
        .call('patch', `/${id}`, { identificationType: 'microchip' })
        .expect(200);
      expect(changed.body).toMatchObject({ identificationType: 'microchip' });
      const act = await owner
        .call('post', `/${id}/health-records`, {
          type: 'surgery',
          title: 'Contrôle',
          date: '2026-02-01',
          details: { note: 'a\ud83db', liste: ['c\ud83d'] },
        })
        .expect(201);
      expect(act.body).toMatchObject({ details: { note: 'ab', liste: ['c'] } });
    });

    it('le client ne peut pas s’archiver ou se réactiver par la modification', async () => {
      const owner = await account();
      const id = await owner.animal();
      for (const body of [
        { archivedAt: null },
        { archivedAt: '2026-01-01' },
        { archiveReason: 'other' },
      ])
        await owner.call('patch', `/${id}`, body).expect(400);
    });
  });
});
