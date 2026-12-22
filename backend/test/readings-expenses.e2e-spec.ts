import { randomUUID } from 'crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/create-app';
import { IdBody, bodyOf } from './utils/http';

jest.setTimeout(60000);

const SPECIES_ID = 5221172;

interface Reading extends IdBody {
  takenAt: string;
  temperatureC: number | null;
  ammonia: number | null;
  notes: string | null;
}
interface Expense extends IdBody {
  createdAt: string;
  amountCents: number;
  currency: string;
  category: string;
  spentAt: string;
  label: string | null;
  animal: { id: string; name: string } | null;
}
interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
interface Summary {
  year: number;
  years: number[];
  currencies: {
    currency: string;
    yearCents: number;
    monthCents: number;
    count: number;
    byCategory: { category: string; cents: number }[];
    months: { month: string; cents: number }[];
  }[];
}

describe('E2E — relevés d’habitat et dépenses', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  let owner: { id: string; token: string };
  let stranger: { id: string; token: string };
  let animalId: string;
  let strangerAnimalId: string;

  /** Compte gratuit : aucune des deux fonctions n'est réservée au Premium. */
  async function createUser(tag: string) {
    const email = `suivi-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@captivia.local`;
    const user = await prisma.user.create({
      data: { email, passwordHash: 'x', locale: 'fr', isPremium: false },
    });
    return {
      id: user.id,
      token: app.get(JwtService).sign({ sub: user.id, email }),
    };
  }

  function call(
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    token: string,
    body?: object,
  ) {
    const req = request(url)
      [method](path)
      .set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  }

  beforeAll(async () => {
    ({ app, url } = await createTestApp());
    prisma = app.get(PrismaService);
    owner = await createUser('owner');
    stranger = await createUser('stranger');
    const animal = (userId: string, name: string) =>
      prisma.animal.create({ data: { userId, speciesId: SPECIES_ID, name } });
    animalId = (await animal(owner.id, 'Nérée')).id;
    strangerAnimalId = (await animal(stranger.id, 'Autre')).id;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.user.deleteMany({
        where: { id: { in: [owner?.id, stranger?.id].filter(Boolean) } },
      });
    }
    if (app) await app.close();
  });

  describe('relevés', () => {
    const base = () => `/users/me/animals/${animalId}/readings`;

    it('sans session → 401', async () => {
      await request(url).get(base()).expect(401);
      await request(url).post(base()).send({ ph: 7 }).expect(401);
    });

    it('création : date par défaut, zéro conservé, champ inconnu ou hors bornes refusé', async () => {
      const created = bodyOf<Reading>(
        await call('post', base(), owner.token, {
          temperatureC: 25.5,
          ammonia: 0,
          notes: ' eau claire ',
        }).expect(201),
      );
      expect(created).toMatchObject({
        temperatureC: 25.5,
        ammonia: 0,
        notes: 'eau claire',
      });
      expect(Math.abs(Date.now() - Date.parse(created.takenAt))).toBeLessThan(
        60_000,
      );

      await call('post', base(), owner.token, { ph: 15 }).expect(400);
      await call('post', base(), owner.token, { ph: '' }).expect(400);
      await call('post', base(), owner.token, { ph: 7, animalId: 'x' }).expect(
        400,
      );
      await call('delete', `${base()}/${created.id}`, owner.token).expect(204);
    });

    it('au moins une mesure, à la création comme après une modification', async () => {
      const empty = await call('post', base(), owner.token, {
        notes: 'rien mesuré',
      }).expect(400);
      expect(bodyOf<{ code: string }>(empty).code).toBe('READING_EMPTY');

      const { id } = bodyOf<IdBody>(
        await call('post', base(), owner.token, { ph: 7 }).expect(201),
      );
      const cleared = await call('patch', `${base()}/${id}`, owner.token, {
        ph: null,
      }).expect(400);
      expect(bodyOf<{ code: string }>(cleared).code).toBe('READING_EMPTY');
      const swapped = await call('patch', `${base()}/${id}`, owner.token, {
        ph: null,
        kh: 5,
      }).expect(200);
      expect(swapped.body).toMatchObject({ ph: null, kh: 5 });
      await call('delete', `${base()}/${id}`, owner.token).expect(204);
      await call('delete', `${base()}/${id}`, owner.token).expect(404);
    });

    it('pagination : aucune perte à date égale, ni après la suppression de la ligne du curseur', async () => {
      const at = (day: number) =>
        new Date(`2026-09-${String(day).padStart(2, '0')}T08:00:00Z`);
      await prisma.environmentReading.createMany({
        data: [1, 2, 2, 2, 3].map((day, index) => ({
          animalId,
          takenAt: at(day),
          temperatureC: 20 + index,
        })),
      });
      const first = bodyOf<Page<Reading>>(
        await call('get', `${base()}?limit=2`, owner.token).expect(200),
      );
      expect(first.items.map((r) => r.takenAt)).toEqual([
        at(3).toISOString(),
        at(2).toISOString(),
      ]);
      await call(
        'delete',
        `${base()}/${first.items[1].id}`,
        owner.token,
      ).expect(204);
      const second = bodyOf<Page<Reading>>(
        await call(
          'get',
          `${base()}?limit=2&cursor=${first.nextCursor}`,
          owner.token,
        ).expect(200),
      );
      const third = bodyOf<Page<Reading>>(
        await call(
          'get',
          `${base()}?limit=2&cursor=${second.nextCursor}`,
          owner.token,
        ).expect(200),
      );
      const all = [...first.items, ...second.items, ...third.items];
      expect(new Set(all.map((r) => r.id)).size).toBe(5);
      expect(third.nextCursor).toBeNull();

      const recent = bodyOf<Page<Reading>>(
        await call(
          'get',
          `${base()}?from=2026-09-02T12:00:00.000Z`,
          owner.token,
        ).expect(200),
      );
      expect(recent.items).toHaveLength(1);
      const bad = await call(
        'get',
        `${base()}?cursor=nimporte`,
        owner.token,
      ).expect(400);
      expect(bodyOf<{ code: string }>(bad).code).toBe('INVALID_CURSOR');
      await call('get', `${base()}?limit=201`, owner.token).expect(400);
    });

    it("relevés d'un autre compte : ni lecture, ni écriture, même avec le bon identifiant", async () => {
      const foreign = await prisma.environmentReading.create({
        data: { animalId: strangerAnimalId, takenAt: new Date(), ph: 7 },
      });
      const theirs = `/users/me/animals/${strangerAnimalId}/readings`;
      await call('get', theirs, owner.token).expect(403);
      await call('post', theirs, owner.token, { ph: 7 }).expect(403);
      await call('delete', `${theirs}/${foreign.id}`, owner.token).expect(403);
      // Identifiant d'un autre compte glissé dans l'URL de son propre animal.
      await call('get', `${base()}/${foreign.id}`, owner.token).expect(404);
      await call('patch', `${base()}/${foreign.id}`, owner.token, {
        ph: 1,
      }).expect(404);
      await call('delete', `${base()}/${foreign.id}`, owner.token).expect(404);
      await call(
        'get',
        '/users/me/animals/inconnu/readings',
        owner.token,
      ).expect(404);
      expect(
        (
          await prisma.environmentReading.findUniqueOrThrow({
            where: { id: foreign.id },
          })
        ).ph,
      ).toBe(7);
    });

    it('envoi répété avec le même identifiant : un seul relevé, le dernier contenu', async () => {
      const id = randomUUID();
      const takenAt = '2026-02-01T08:00:00.000Z';
      const replies = await Promise.all(
        [1, 2, 3].map(() =>
          call('post', base(), owner.token, { id, takenAt, ph: 7, gh: 8 }),
        ),
      );
      expect(replies.map((r) => r.status)).toEqual([201, 201, 201]);
      // Corrigé puis renvoyé après une réponse perdue : la mesure retirée ne reste pas.
      const fixed = await call('post', base(), owner.token, { id, ph: 7.2 });
      expect(fixed.body).toMatchObject({ id, ph: 7.2, gh: null, takenAt });
      expect(await prisma.environmentReading.count({ where: { id } })).toBe(1);

      const foreign = await prisma.environmentReading.create({
        data: { animalId: strangerAnimalId, takenAt: new Date(), ph: 7 },
      });
      await call('post', base(), owner.token, { id: foreign.id, ph: 1 }).expect(
        409,
      );
      expect(
        await prisma.environmentReading.findUnique({
          where: { id: foreign.id },
        }),
      ).toMatchObject({ animalId: strangerAnimalId, ph: 7 });
      await call('post', base(), owner.token, { id: 'x', ph: 7 }).expect(400);
      await call('patch', `${base()}/${id}`, owner.token, {
        id: randomUUID(),
      }).expect(400);
    });

    it('animal archivé : lecture oui, écriture 409', async () => {
      const { id } = bodyOf<IdBody>(
        await call('post', base(), owner.token, { ph: 7 }).expect(201),
      );
      await prisma.animal.update({
        where: { id: animalId },
        data: { archivedAt: new Date(), archiveReason: 'other' },
      });
      try {
        await call('get', base(), owner.token).expect(200);
        for (const res of [
          await call('post', base(), owner.token, { ph: 7 }),
          await call('patch', `${base()}/${id}`, owner.token, { ph: 6 }),
          await call('delete', `${base()}/${id}`, owner.token),
        ]) {
          expect(res.status).toBe(409);
          expect(bodyOf<{ code: string }>(res).code).toBe('ANIMAL_ARCHIVED');
        }
      } finally {
        await prisma.animal.update({
          where: { id: animalId },
          data: { archivedAt: null, archiveReason: null },
        });
      }
    });
  });

  describe('dépenses', () => {
    const base = '/users/me/expenses';
    const expense = (change: object = {}) => ({
      amountCents: 1000,
      currency: 'EUR',
      category: 'food',
      spentAt: '2026-03-05',
      ...change,
    });

    beforeEach(() =>
      prisma.expense.deleteMany({
        where: { userId: { in: [owner.id, stranger.id] } },
      }),
    );

    it('sans session → 401', async () => {
      await request(url).get(base).expect(401);
      await request(url).get(`${base}/summary`).expect(401);
    });

    it('créer, relire, modifier, retirer l’animal, supprimer', async () => {
      const created = bodyOf<Expense>(
        await call(
          'post',
          base,
          owner.token,
          expense({ animalId, label: 'Granulés' }),
        ).expect(201),
      );
      expect(created).toMatchObject({
        amountCents: 1000,
        currency: 'EUR',
        spentAt: '2026-03-05',
        label: 'Granulés',
        animal: { id: animalId, name: 'Nérée' },
      });
      const updated = await call(
        'patch',
        `${base}/${created.id}`,
        owner.token,
        { amountCents: 1550, animalId: null },
      ).expect(200);
      expect(updated.body).toMatchObject({
        amountCents: 1550,
        category: 'food',
        label: 'Granulés',
        animal: null,
      });
      await call('delete', `${base}/${created.id}`, owner.token).expect(204);
      await call('get', `${base}/${created.id}`, owner.token).expect(404);
    });

    it('supprimer puis rétablir : même identifiant, même place, jamais de doublon', async () => {
      const first = bodyOf<Expense>(
        await call('post', base, owner.token, expense()).expect(201),
      );
      const second = bodyOf<Expense>(
        await call('post', base, owner.token, expense()).expect(201),
      );
      await call('delete', `${base}/${first.id}`, owner.token).expect(204);
      const { createdAt } = first;
      const restore = expense({ id: first.id, createdAt });
      const replies = await Promise.all([
        call('post', base, owner.token, restore),
        call('post', base, owner.token, restore),
      ]);
      expect(replies.map((r) => r.status)).toEqual([201, 201]);
      const list = await call('get', base, owner.token).expect(200);
      expect(bodyOf<{ items: Expense[] }>(list).items.map((e) => e.id)).toEqual(
        [second.id, first.id],
      );

      // L'identifiant d'une dépense d'un autre compte : refusé, sans effet.
      await call('post', base, stranger.token, restore).expect(409);
      expect(
        await prisma.expense.findUnique({ where: { id: first.id } }),
      ).toMatchObject({ userId: owner.id, amountCents: 1000 });
      const future = new Date(Date.now() + 60_000).toISOString();
      await call(
        'post',
        base,
        owner.token,
        expense({ createdAt: future }),
      ).expect(400);
    });

    it("dépense ou animal d'un autre compte → 404, sans effet", async () => {
      await call(
        'post',
        base,
        owner.token,
        expense({ animalId: strangerAnimalId }),
      ).expect(404);
      const theirs = bodyOf<Expense>(
        await call('post', base, stranger.token, expense()).expect(201),
      );
      const path = `${base}/${theirs.id}`;
      await call('get', path, owner.token).expect(404);
      await call('patch', path, owner.token, { amountCents: 1 }).expect(404);
      await call('delete', path, owner.token).expect(404);
      const mine = bodyOf<Expense>(
        await call('post', base, owner.token, expense()).expect(201),
      );
      await call('patch', `${base}/${mine.id}`, owner.token, {
        animalId: strangerAnimalId,
      }).expect(404);
      const list = bodyOf<Page<Expense>>(
        await call('get', base, owner.token).expect(200),
      );
      expect(list.items.map((e) => e.id)).toEqual([mine.id]);
      expect(await prisma.expense.count({ where: { id: theirs.id } })).toBe(1);
    });

    it('filtres et pagination, y compris plusieurs dépenses le même jour', async () => {
      for (const change of [
        { spentAt: '2026-03-05', animalId },
        { spentAt: '2026-03-05', category: 'vet' },
        { spentAt: '2026-03-05' },
        { spentAt: '2025-12-31' },
      ]) {
        await call('post', base, owner.token, expense(change)).expect(201);
      }
      const list = async (query: string) =>
        bodyOf<Page<Expense>>(
          await call('get', `${base}?${query}`, owner.token).expect(200),
        );
      expect((await list('year=2026')).items).toHaveLength(3);
      expect((await list('year=2025')).items).toHaveLength(1);
      expect((await list(`animalId=${animalId}`)).items).toHaveLength(1);
      expect((await list('animalId=none')).items).toHaveLength(3);
      expect((await list('category=vet&year=2026')).items).toHaveLength(1);

      const seen: string[] = [];
      let cursor: string | null = '';
      while (cursor !== null) {
        const page: Page<Expense> = await list(`limit=1&cursor=${cursor}`);
        seen.push(...page.items.map((e) => e.id));
        cursor = page.nextCursor;
      }
      expect(seen).toHaveLength(4);
      expect(new Set(seen).size).toBe(4);
      await call('get', `${base}?category=jouets`, owner.token).expect(400);
    });

    it('totaux par devise, sans jamais les additionner ; jours de début et de fin d’année à leur place', async () => {
      for (const change of [
        { spentAt: '2026-01-01', amountCents: 100 },
        { spentAt: '2026-12-22', amountCents: 200, category: 'vet' },
        { spentAt: '2025-12-31', amountCents: 5000 },
        { spentAt: '2026-12-22', amountCents: 700, currency: 'CHF', animalId },
      ]) {
        await call('post', base, owner.token, expense(change)).expect(201);
      }
      await call(
        'post',
        base,
        stranger.token,
        expense({ spentAt: '2026-12-22', amountCents: 999_999 }),
      ).expect(201);

      const summary = async (query: string) =>
        bodyOf<Summary>(
          await call('get', `${base}/summary?${query}`, owner.token).expect(
            200,
          ),
        );
      const december = await summary('year=2026&month=12');
      expect(december.years).toEqual([2026, 2025]);
      expect(december.currencies).toHaveLength(2);
      const eur = december.currencies.find((c) => c.currency === 'EUR')!;
      expect(eur).toMatchObject({
        yearCents: 300,
        monthCents: 200,
        count: 2,
        byCategory: [
          { category: 'vet', cents: 200 },
          { category: 'food', cents: 100 },
        ],
      });
      expect(eur.months[0]).toEqual({ month: '2026-01', cents: 100 });
      expect(
        december.currencies.find((c) => c.currency === 'CHF'),
      ).toMatchObject({ yearCents: 700, monthCents: 700 });

      const january = await summary('year=2026&month=1');
      const window = january.currencies.find((c) => c.currency === 'EUR')!;
      expect(window.monthCents).toBe(100);
      expect(window.months[10]).toEqual({ month: '2025-12', cents: 5000 });

      const filtered = await summary(`year=2026&month=12&animalId=${animalId}`);
      expect(filtered.currencies.map((c) => c.currency)).toEqual(['CHF']);
      expect(filtered.years).toEqual([2026, 2025]);
      await call('get', `${base}/summary?month=13`, owner.token).expect(400);
    });

    it('supprimer un animal garde la dépense, sans animal', async () => {
      const animal = await prisma.animal.create({
        data: { userId: owner.id, speciesId: SPECIES_ID, name: 'Éphémère' },
      });
      const created = bodyOf<Expense>(
        await call(
          'post',
          base,
          owner.token,
          expense({ animalId: animal.id }),
        ).expect(201),
      );
      await prisma.animal.delete({ where: { id: animal.id } });
      const kept = await call(
        'get',
        `${base}/${created.id}`,
        owner.token,
      ).expect(200);
      expect(bodyOf<Expense>(kept).animal).toBeNull();
    });
  });
});
