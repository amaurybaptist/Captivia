/**
 * Filiation : boucles, liens posés en même temps, sexe ou espèce corrigés après coup, et temps de
 * la remontée sur une grande lignée. Prérequis : base migrée ET seedée.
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
const GENERATIONS = 2000;

describe('Filiation (E2E)', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  let userId: string;
  let token: string;

  const add = (data: {
    id?: string;
    name?: string;
    sex?: string;
    fatherId?: string;
    motherId?: string;
  }) =>
    prisma.animal
      .create({
        data: { userId, speciesId: SPECIES_ID, name: 'Lignée', ...data },
      })
      .then(({ id }) => id);
  const patch = (id: string, body: object) =>
    request(url)
      .patch(`/users/me/animals/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  beforeAll(async () => {
    ({ app, url } = await createTestApp());
    prisma = app.get(PrismaService);
    const user = await prisma.user.create({
      data: {
        email: `lignee-${randomUUID()}@example.test`,
        passwordHash: 'x',
        isPremium: true,
      },
    });
    userId = user.id;
    token = app.get(JwtService).sign({ sub: user.id, email: user.email });
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: userId } });
    await app.close();
  });

  it('deux liens croisés posés en même temps : jamais les deux', async () => {
    for (let round = 0; round < 8; round++) {
      const a = await add({});
      const b = await add({});
      const statuses = await Promise.all([
        patch(a, { fatherId: b }).then((res) => res.status),
        patch(b, { fatherId: a }).then((res) => res.status),
      ]);
      expect(statuses.sort()).toEqual([200, 400]);
    }
  });

  it('le même animal ne peut pas être le père et la mère', async () => {
    const parent = await add({ sex: 'unknown' });
    const child = await add({ fatherId: parent });
    const res = await patch(child, { motherId: parent }).expect(400);
    expect(bodyOf<ErrorBody>(res).code).toBe('SAME_ANIMAL_BOTH_PARENTS');
    // Déplacer le lien d'un rôle à l'autre, en une fois, reste possible.
    await patch(child, { fatherId: null, motherId: parent }).expect(200);
  });

  it('sexe corrigé après coup : refusé tant qu’un petit le contredit', async () => {
    const father = await add({ sex: 'unknown' });
    const child = await add({ fatherId: father });
    const res = await patch(father, { sex: 'female' }).expect(400);
    expect(bodyOf<ErrorBody>(res).code).toBe('SEX_CONFLICTS_WITH_OFFSPRING');
    await patch(father, { sex: 'male' }).expect(200);
    await patch(child, { fatherId: null }).expect(200);
    await patch(father, { sex: 'female' }).expect(200);
  });

  it('un seul parent modifié : l’autre, devenu douteux, ne bloque pas', async () => {
    const mother = await add({ sex: 'male' });
    const father = await add({ sex: 'male' });
    const child = await add({ motherId: mother });
    await patch(child, { fatherId: father }).expect(200);
    await patch(child, { name: 'Renommé', motherId: mother }).expect(200);
  });

  it('une naissance ancienne enregistrée avec une heure se compare au jour', async () => {
    const father = await add({});
    const child = await add({});
    const at = (id: string, birthDate: string) =>
      prisma.animal.update({ where: { id }, data: { birthDate } });
    await at(father, '2026-04-01T10:00:00.000Z');
    await patch(child, { birthDate: '2026-04-01', fatherId: father }).expect(
      200,
    );
    // Lien ancien et incohérent : renvoyer le même jour n'est pas un changement.
    await at(father, '2026-05-01T00:00:00.000Z');
    await at(child, '2026-04-01T10:00:00.000Z');
    await patch(child, { name: 'Z', birthDate: '2026-04-01' }).expect(200);
  });

  it(`${GENERATIONS} générations : la boucle est vue, et la vérification reste rapide`, async () => {
    const ids = Array.from({ length: GENERATIONS }, () => randomUUID());
    await prisma.animal.createMany({
      data: ids.map((id, i) => ({
        id,
        userId,
        speciesId: SPECIES_ID,
        name: `G${i}`,
        // Père et mère liés à deux générations voisines : les chemins se recroisent sans cesse.
        fatherId: ids[i - 1] ?? null,
        motherId: ids[i - 2] ?? null,
      })),
    });
    const oldest = ids[0];
    const youngest = ids[GENERATIONS - 1];
    const started = performance.now();
    const res = await patch(oldest, { fatherId: youngest }).expect(400);
    const elapsed = performance.now() - started;
    expect(bodyOf<ErrorBody>(res).code).toBe('PARENT_IS_DESCENDANT');
    expect(elapsed).toBeLessThan(2000);
    console.info(
      `Remontée de ${GENERATIONS} générations : ${Math.round(elapsed)} ms`,
    );
  });

  it('chaque animal de la liste porte sa fiche d’espèce, pour proposer des parents proches', async () => {
    const res = await request(url)
      .get('/users/me/animals?limit=1')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(
      bodyOf<{ speciesProfile: { scientificName: string } }[]>(res)[0]
        .speciesProfile.scientificName,
    ).toEqual(expect.any(String));
  });
});
