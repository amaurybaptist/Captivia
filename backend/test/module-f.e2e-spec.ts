import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { ErrorBody, IdBody, bodyOf, httpServer } from './utils/http';
import * as crypto from 'crypto';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { CacheModule } from '../src/cache/cache.module';
import { TestCacheModule } from './test-cache.module';
import { PrismaService } from '../src/prisma/prisma.service';

// Boot NestJS + Prisma peut prendre du temps sur Windows
jest.setTimeout(60000);

const PASSWORD = 'ModuleF123!';

/** Email jetable unique. */
function makeEmail(tag: string): string {
  return `module-f-${tag}-${Date.now()}-${Math.floor(Math.random() * 1000)}@captivia.local`;
}

/** Forme (partielle) d'un animal avec ses parents consultée par ces tests. */
interface ParentageBody {
  groupName: string;
  fatherId: string | null;
  motherId: string | null;
  father: { photos: unknown };
  mother: { photos: unknown };
}

describe('Module F E2E — parenté (père/mère) & groupement', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  const createdEmails: string[] = [];

  async function createUser(
    email: string,
    isPremium: boolean,
  ): Promise<{ email: string; token: string; userId: string }> {
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    const user = await prisma.user.create({
      data: { email, passwordHash, locale: 'fr', isPremium },
    });
    createdEmails.push(email);
    const token = jwtService.sign({ sub: user.id, email: user.email });
    return { email, token, userId: user.id };
  }

  async function createAnimal(
    token: string,
    name: string,
    sex: string,
  ): Promise<string> {
    const res = await request(httpServer(app))
      .post('/users/me/animals')
      .set('Authorization', `Bearer ${token}`)
      .send({ speciesId: 5221172, name, sex })
      .expect(201);
    return bodyOf<IdBody>(res).id;
  }

  beforeAll(async () => {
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
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
  });

  afterAll(async () => {
    if (prisma && createdEmails.length > 0) {
      await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
    }
    if (app) await app.close();
  });

  describe('1. Validations parenté (update)', () => {
    let token: string;
    let maleId: string;
    let otherMaleId: string;
    let femaleId: string;
    let babyId: string;
    let unknownId: string;

    it('setup : compte premium + 5 animaux (2 male/femelle/bebe/inconnu)', async () => {
      const acc = await createUser(makeEmail('parents'), true);
      token = acc.token;
      maleId = await createAnimal(token, 'F-Pere', 'male');
      otherMaleId = await createAnimal(token, 'F-AutreMale', 'male');
      femaleId = await createAnimal(token, 'F-Mere', 'female');
      babyId = await createAnimal(token, 'F-Bebe', 'unknown');
      unknownId = await createAnimal(token, 'F-Inconnu', 'unknown');
    });

    it('PATCH male.fatherId = femelle → 400 (sexe incohérent : père doit être male)', async () => {
      const res = await request(httpServer(app))
        .patch(`/users/me/animals/${maleId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fatherId: femaleId })
        .expect(400);
      expect(bodyOf<ErrorBody>(res).message).toContain(
        'Father must be a male animal',
      );
    });

    it('PATCH male.motherId = autre male → 400 (sexe incohérent : mère doit être female)', async () => {
      const res = await request(httpServer(app))
        .patch(`/users/me/animals/${maleId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ motherId: otherMaleId })
        .expect(400);
      expect(bodyOf<ErrorBody>(res).message).toContain(
        'Mother must be a female animal',
      );
    });

    it('PATCH male.fatherId = lui-même → 400 (self-parent)', async () => {
      const res = await request(httpServer(app))
        .patch(`/users/me/animals/${maleId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fatherId: maleId })
        .expect(400);
      expect(bodyOf<ErrorBody>(res).message).toContain(
        'An animal cannot be its own parent',
      );
    });

    it("PATCH male.fatherId = animal d'un autre user → 400 (same owner)", async () => {
      const other = await createUser(makeEmail('other-parent'), true);
      const otherMaleId = await createAnimal(other.token, 'F-Other', 'male');

      const res = await request(httpServer(app))
        .patch(`/users/me/animals/${maleId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fatherId: otherMaleId })
        .expect(400);
      expect(bodyOf<ErrorBody>(res).message).toContain(
        'Parent must belong to the same owner',
      );
    });

    it('PATCH fatherId inexistant → 400 (same owner)', async () => {
      const res = await request(httpServer(app))
        .patch(`/users/me/animals/${maleId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fatherId: crypto.randomUUID() })
        .expect(400);
      expect(bodyOf<ErrorBody>(res).message).toContain(
        'Parent must belong to the same owner',
      );
    });

    it('PATCH fatherId non-UUID → 400 (DTO)', () => {
      return request(httpServer(app))
        .patch(`/users/me/animals/${maleId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fatherId: 'pas-un-uuid' })
        .expect(400);
    });

    it('PATCH groupName > 100 chars → 400 (DTO MaxLength)', () => {
      return request(httpServer(app))
        .patch(`/users/me/animals/${maleId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ groupName: 'x'.repeat(101) })
        .expect(400);
    });

    it('PATCH groupName 100 chars → 200 (limite exacte acceptée)', async () => {
      const res = await request(httpServer(app))
        .patch(`/users/me/animals/${maleId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ groupName: 'y'.repeat(100) })
        .expect(200);
      expect(bodyOf<ParentageBody>(res).groupName).toHaveLength(100);
    });

    it('PATCH bebe.fatherId = parent sexe unknown → 200 (accepté)', async () => {
      const res = await request(httpServer(app))
        .patch(`/users/me/animals/${babyId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fatherId: unknownId })
        .expect(200);
      expect(bodyOf<ParentageBody>(res).father).toMatchObject({
        id: unknownId,
        sex: 'unknown',
      });
    });

    it('PATCH bebe.fatherId = null → 200 (lien effacé)', async () => {
      const res = await request(httpServer(app))
        .patch(`/users/me/animals/${babyId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fatherId: null })
        .expect(200);
      expect(bodyOf<ParentageBody>(res).fatherId).toBeNull();
      expect(bodyOf<ParentageBody>(res).father).toBeNull();
    });

    it('PATCH valide : bebe.fatherId=male, motherId=femelle → 200 avec parents', async () => {
      const res = await request(httpServer(app))
        .patch(`/users/me/animals/${babyId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fatherId: maleId, motherId: femaleId })
        .expect(200);

      expect(bodyOf<ParentageBody>(res).fatherId).toBe(maleId);
      expect(bodyOf<ParentageBody>(res).motherId).toBe(femaleId);
      expect(bodyOf<ParentageBody>(res).father).toMatchObject({
        id: maleId,
        name: 'F-Pere',
        sex: 'male',
      });
      expect(bodyOf<ParentageBody>(res).father.photos).toEqual([]);
      expect(bodyOf<ParentageBody>(res).mother).toMatchObject({
        id: femaleId,
        name: 'F-Mere',
        sex: 'female',
      });
    });

    it('findOne retourne les parents (id, name, sex, photos)', async () => {
      const res = await request(httpServer(app))
        .get(`/users/me/animals/${babyId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(bodyOf<ParentageBody>(res).father).toMatchObject({
        id: maleId,
        name: 'F-Pere',
        sex: 'male',
      });
      expect(bodyOf<ParentageBody>(res).father.photos).toEqual([]);
      expect(bodyOf<ParentageBody>(res).mother).toMatchObject({
        id: femaleId,
        name: 'F-Mere',
        sex: 'female',
      });
      expect(bodyOf<ParentageBody>(res).mother.photos).toEqual([]);
    });

    it('findAll inclut les parents', async () => {
      const res = await request(httpServer(app))
        .get('/users/me/animals')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      const baby = bodyOf<(IdBody & ParentageBody)[]>(res).find(
        (a) => a.id === babyId,
      );
      expect(baby).toBeDefined();
      expect(baby!.father).toMatchObject({ id: maleId, sex: 'male' });
      expect(baby!.mother).toMatchObject({ id: femaleId, sex: 'female' });
    });

    it('PATCH groupName → 200 (trim + persistance)', async () => {
      const res = await request(httpServer(app))
        .patch(`/users/me/animals/${babyId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ groupName: '  Enclos Nord  ' })
        .expect(200);
      expect(bodyOf<ParentageBody>(res).groupName).toBe('Enclos Nord');

      const get = await request(httpServer(app))
        .get(`/users/me/animals/${babyId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(bodyOf<ParentageBody>(get).groupName).toBe('Enclos Nord');
    });
  });

  describe('2. Endpoint offspring (portée)', () => {
    let token: string;
    let maleId: string;
    let femaleId: string;
    let babyId: string;
    let otherToken: string;

    it('setup : male/femelle/bebe liés + compte tiers', async () => {
      const acc = await createUser(makeEmail('offspring'), true);
      token = acc.token;
      maleId = await createAnimal(token, 'F-Pere', 'male');
      femaleId = await createAnimal(token, 'F-Mere', 'female');
      babyId = await createAnimal(token, 'F-Bebe', 'unknown');

      await request(httpServer(app))
        .patch(`/users/me/animals/${babyId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fatherId: maleId, motherId: femaleId })
        .expect(200);

      const other = await createUser(makeEmail('offspring-other'), true);
      otherToken = other.token;
      await createAnimal(other.token, 'F-Autre', 'male');
    });

    it('GET offspring du male → contient bebe (fatherId)', async () => {
      const res = await request(httpServer(app))
        .get(`/users/me/animals/${maleId}/offspring`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      const baby = bodyOf<{ id: string }[]>(res).find((a) => a.id === babyId);
      expect(baby).toBeDefined();
      expect(baby).toMatchObject({
        fatherId: maleId,
        motherId: femaleId,
        name: 'F-Bebe',
        sex: 'unknown',
      });
      expect(baby).toHaveProperty('birthDate');
      expect(baby).toHaveProperty('photos');
    });

    it('GET offspring de la femelle → contient bebe (motherId)', async () => {
      const res = await request(httpServer(app))
        .get(`/users/me/animals/${femaleId}/offspring`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(bodyOf<{ id: string }[]>(res).some((a) => a.id === babyId)).toBe(
        true,
      );
    });

    it('listes et parents : une seule photo par animal, la fiche garde les siennes', async () => {
      const photos = ['https://example.com/1.jpg', 'https://example.com/2.jpg'];
      const first = [photos[0]];
      type WithPhotos = {
        id: string;
        photos: string[];
        father?: { photos: string[] } | null;
      };
      const call = async (
        method: 'get' | 'patch',
        path: string,
        body?: object,
      ) =>
        request(httpServer(app))
          [method](`/users/me/animals${path}`)
          .set('Authorization', `Bearer ${token}`)
          .send(body)
          .expect(200);

      await call('patch', `/${maleId}`, { photos });
      const updated = bodyOf<WithPhotos>(
        await call('patch', `/${babyId}`, { photos }),
      );
      expect(updated.photos).toEqual(photos);
      expect(updated.father?.photos).toEqual(first);

      const sheet = bodyOf<WithPhotos>(await call('get', `/${babyId}`));
      expect(sheet.photos).toEqual(photos);
      expect(sheet.father?.photos).toEqual(first);

      const listed = bodyOf<WithPhotos[]>(await call('get', '')).find(
        (a) => a.id === babyId,
      );
      expect(listed?.photos).toEqual(first);
      expect(listed?.father?.photos).toEqual(first);

      const offspring = bodyOf<WithPhotos[]>(
        await call('get', `/${maleId}/offspring`),
      );
      expect(offspring.map((a) => a.photos)).toEqual([first]);
    });

    it('GET offspring animal sans petits → []', async () => {
      const res = await request(httpServer(app))
        .get(`/users/me/animals/${babyId}/offspring`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toEqual([]);
    });

    it('GET offspring animal d’autrui → 403', () => {
      return request(httpServer(app))
        .get(`/users/me/animals/${maleId}/offspring`)
        .set('Authorization', `Bearer ${otherToken}`)
        .expect(403);
    });

    it('GET offspring animal inexistant → 404', () => {
      return request(httpServer(app))
        .get(`/users/me/animals/${crypto.randomUUID()}/offspring`)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
    });

    it('GET offspring sans token → 401', () => {
      return request(httpServer(app))
        .get(`/users/me/animals/${maleId}/offspring`)
        .expect(401);
    });
  });

  describe('3. Parenté à la création (create)', () => {
    let token: string;
    let maleId: string;
    let femaleId: string;

    it('setup : compte premium + male/femelle', async () => {
      const acc = await createUser(makeEmail('create-parents'), true);
      token = acc.token;
      maleId = await createAnimal(token, 'C-Pere', 'male');
      femaleId = await createAnimal(token, 'C-Mere', 'female');
    });

    it('POST avec fatherId=femelle → 400 (sexe incohérent)', async () => {
      const res = await request(httpServer(app))
        .post('/users/me/animals')
        .set('Authorization', `Bearer ${token}`)
        .send({
          speciesId: 5221172,
          name: 'C-BebeX',
          sex: 'unknown',
          fatherId: femaleId,
        })
        .expect(400);
      expect(bodyOf<ErrorBody>(res).message).toContain(
        'Father must be a male animal',
      );
    });

    it('POST avec fatherId + motherId valides → 201 avec parents', async () => {
      const res = await request(httpServer(app))
        .post('/users/me/animals')
        .set('Authorization', `Bearer ${token}`)
        .send({
          speciesId: 5221172,
          name: 'C-Bebe',
          sex: 'unknown',
          fatherId: maleId,
          motherId: femaleId,
          groupName: 'Portée 1',
        })
        .expect(201);

      expect(bodyOf<ParentageBody>(res).fatherId).toBe(maleId);
      expect(bodyOf<ParentageBody>(res).motherId).toBe(femaleId);
      expect(bodyOf<ParentageBody>(res).father).toMatchObject({
        id: maleId,
        sex: 'male',
      });
      expect(bodyOf<ParentageBody>(res).mother).toMatchObject({
        id: femaleId,
        sex: 'female',
      });
      expect(bodyOf<ParentageBody>(res).groupName).toBe('Portée 1');
    });
  });

  describe('4. Familles impossibles et correction de l’espèce (CRIT-06, CRIT-10)', () => {
    const GECKO = 5221172;
    let token: string;
    let mammalId: number;
    let otherReptileId: number;

    const add = async (body: Record<string, unknown>): Promise<string> => {
      const res = await request(httpServer(app))
        .post('/users/me/animals')
        .set('Authorization', `Bearer ${token}`)
        .send({ speciesId: GECKO, ...body })
        .expect(201);
      return bodyOf<IdBody>(res).id;
    };
    const change = (id: string, body: Record<string, unknown>) =>
      request(httpServer(app))
        .patch(`/users/me/animals/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body);
    const refused = async (
      call: ReturnType<typeof change>,
      code: string,
    ): Promise<void> => {
      const res = await call.expect(400);
      expect(bodyOf<{ code: string }>(res).code).toBe(code);
    };

    beforeAll(async () => {
      token = (await createUser(makeEmail('lineage'), true)).token;
      const species = (category: string) =>
        prisma.speciesProfile.findFirstOrThrow({
          where: { category, speciesId: { not: GECKO } },
          select: { speciesId: true },
        });
      mammalId = (await species('mammifère')).speciesId;
      otherReptileId = (await species('reptile')).speciesId;
    });

    it('une petite-fille ne peut pas devenir la mère de sa grand-mère', async () => {
      const grandmother = await add({ name: 'L-GM', sex: 'female' });
      const mother = await add({
        name: 'L-M',
        sex: 'female',
        motherId: grandmother,
      });
      const daughter = await add({
        name: 'L-F',
        sex: 'female',
        motherId: mother,
      });
      await refused(
        change(grandmother, { motherId: mother }),
        'PARENT_IS_DESCENDANT',
      );
      await refused(
        change(grandmother, { motherId: daughter }),
        'PARENT_IS_DESCENDANT',
      );
    });

    it('une boucle déjà enregistrée n’empêche ni la vérification ni la correction', async () => {
      const a = await add({ name: 'L-A', sex: 'female' });
      const b = await add({ name: 'L-B', sex: 'female', motherId: a });
      await prisma.animal.update({ where: { id: a }, data: { motherId: b } });
      const c = await add({ name: 'L-C', sex: 'female' });
      await change(c, { motherId: a }).expect(200);
      await change(a, { name: 'L-A2', motherId: null }).expect(200);
    });

    it('un parent né après son petit est refusé, à la création comme à la correction', async () => {
      const mother = await add({
        name: 'L-Jeune',
        sex: 'female',
        birthDate: '2023-05-01',
      });
      const res = await request(httpServer(app))
        .post('/users/me/animals')
        .set('Authorization', `Bearer ${token}`)
        .send({
          speciesId: GECKO,
          name: 'L-Vieux',
          birthDate: '2020-01-01',
          motherId: mother,
        })
        .expect(400);
      expect(bodyOf<{ code: string }>(res).code).toBe(
        'PARENT_BORN_AFTER_CHILD',
      );

      const child = await add({
        name: 'L-Petit',
        birthDate: '2024-01-01',
        motherId: mother,
      });
      await refused(
        change(child, { birthDate: '2022-01-01' }),
        'PARENT_BORN_AFTER_CHILD',
      );
      await refused(
        change(mother, { birthDate: '2024-06-01' }),
        'PARENT_BORN_AFTER_CHILD',
      );
      await change(mother, { birthDate: null }).expect(200);
    });

    it('espèce corrigée : le carnet et la filiation restent, un croisement dans la classe est admis', async () => {
      const mother = await add({ name: 'L-Mere', sex: 'female' });
      const child = await add({ name: 'L-Enfant', motherId: mother });
      await request(httpServer(app))
        .post(`/users/me/animals/${child}/measurements`)
        .set('Authorization', `Bearer ${token}`)
        .send({ weightKg: 0.05, measuredAt: '2026-01-05' })
        .expect(201);

      const res = await change(child, { speciesId: otherReptileId }).expect(
        200,
      );
      expect(
        bodyOf<{ speciesId: number; motherId: string }>(res),
      ).toMatchObject({ speciesId: otherReptileId, motherId: mother });
      expect(
        await prisma.animalMeasurement.count({ where: { animalId: child } }),
      ).toBe(1);
    });

    it('espèce d’une autre classe : refusée tant que le lien existe, acceptée avec son retrait', async () => {
      const mother = await add({ name: 'L-Mere2', sex: 'female' });
      const child = await add({ name: 'L-Enfant2', motherId: mother });
      await refused(
        change(child, { speciesId: mammalId }),
        'LINEAGE_SPECIES_MISMATCH',
      );
      await refused(
        change(mother, { speciesId: mammalId }),
        'LINEAGE_SPECIES_MISMATCH',
      );
      await change(child, { speciesId: mammalId, motherId: null }).expect(200);
    });
  });
});
