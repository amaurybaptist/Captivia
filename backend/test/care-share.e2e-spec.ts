import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import * as request from 'supertest';
import type { AgendaResult } from '../src/agenda/agenda.types';
import {
  CareGesture,
  CareShareGuestService,
  CareShareView,
} from '../src/care-share/care-share-guest.service';
import {
  CARE_SHARE_RETENTION_DAYS,
  maintenanceCutoffs,
} from '../src/maintenance/maintenance.constants';
import {
  hashShareToken,
  MAX_NOTES_PER_DAY,
  MAX_OPEN_SHARES,
} from '../src/care-share/care-share.policy';
import type { CareShareState } from '../src/care-share/care-share.service';
import { CareShareRateLimitGuard } from '../src/common/guards/rate-limit.guard';
import { MailService } from '../src/mail/mail.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { PushDispatcher } from '../src/notifications/push-dispatcher';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/create-app';
import { bodyOf } from './utils/http';

const SPECIES_ID = 5221172;
const DAY_MS = 86_400_000;
const LONG_AGO = new Date('2024-01-01T00:00:00.000Z');
const day = (offset = 0) =>
  new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

interface Created {
  share: CareShareState;
  url: string;
}
interface Refused {
  code?: string;
  message: unknown;
}

/** Une personne sans compte garde les animaux : elle voit et coche leurs soins, rien d'autre. */
describe('Lien de garde', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  let push: jest.SpyInstance;
  let mail: jest.SpyInstance;
  let guard: jest.SpyInstance;
  const accounts: string[] = [];

  let token: string;
  let userId: string;
  let moka: string;
  let rex: string;
  let repas: string;

  const register = async (data: object = {}) => {
    const user = await prisma.user.create({
      data: {
        email: `garde-${randomUUID()}@captivia.local`,
        emailVerifiedAt: new Date(),
        passwordHash: 'local-test-only',
        timezone: 'UTC',
        locale: 'fr',
        ...data,
      },
    });
    accounts.push(user.id);
    return { token: app.get(JwtService).sign({ sub: user.id }), id: user.id };
  };
  const animal = async (owner: string, name: string, data: object = {}) =>
    (
      await prisma.animal.create({
        data: { userId: owner, speciesId: SPECIES_ID, name, ...data },
      })
    ).id;
  const routine = async (animalId: string, name: string, time = '00:00') =>
    (
      await prisma.routine.create({
        data: {
          animalId,
          name,
          type: 'nourrissage',
          frequency: 'daily',
          schedule: { time, recurrence: 'daily' },
          createdAt: LONG_AGO,
          updatedAt: LONG_AGO,
        },
      })
    ).id;

  const auth = (t = token) => ({ Authorization: `Bearer ${t}` });
  const base = '/users/me/care-shares';
  const create = (body: object = {}, t = token) =>
    request(url)
      .post(base)
      .set(auth(t))
      .send({
        label: 'Week-end chez Léa',
        startsOn: day(),
        endsOn: day(3),
        animalIds: [moka],
        ...body,
      });
  const open = async (body: object = {}) => {
    const created = bodyOf<Created>(await create(body).expect(201));
    return { ...created, link: created.url.split('#')[1] };
  };
  const guest = (path: string, body: object) =>
    request(url).post(`/public/care-shares/${path}`).send(body);
  const view = async (link: string) =>
    bodyOf<CareShareView>(await guest('view', { token: link }).expect(200));
  const occurrence = (id: string, offset = 0) =>
    `routine:${id}:${day(offset)}T00:00:00.000Z`;
  const settled = () => app.get(CareShareGuestService).settled();
  const points = async () =>
    (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).points;

  beforeAll(async () => {
    ({ app, url } = await createTestApp());
    prisma = app.get(PrismaService);
    push = jest.spyOn(app.get(PushDispatcher), 'deliver');
    mail = jest
      .spyOn(app.get(MailService), 'send')
      .mockResolvedValue({ sent: true, simulated: true, attempts: 1 });
    // Tous les tests partagent une adresse : la limite est celle des autres gardes, testée ailleurs.
    guard = jest
      .spyOn(CareShareRateLimitGuard.prototype, 'canActivate')
      .mockResolvedValue(true);
  });

  beforeEach(async () => {
    push.mockReset().mockResolvedValue({ sent: 1, failed: 0, removed: 0 });
    mail.mockClear();
    ({ token, id: userId } = await register());
    moka = await animal(userId, 'Moka', {
      allergies: 'Poulet',
      notes: 'SECRET-NOTE',
      identificationNumber: 'SECRET-PUCE',
      photos: ['https://img.example.test/moka.jpg'],
    });
    rex = await animal(userId, 'SECRET-REX');
    repas = await routine(moka, 'Repas du soir');
    await routine(rex, 'SECRET-SOIN');
  });

  afterAll(async () => {
    guard?.mockRestore();
    await prisma.user.deleteMany({ where: { id: { in: accounts } } });
    if (app) await app.close();
  });

  it('montre les animaux confiés, leurs soins et les contacts, rien d’autre du carnet', async () => {
    await prisma.vaccination.create({
      data: {
        animalId: moka,
        name: 'SECRET-VACCIN',
        date: LONG_AGO,
        nextDueDate: new Date(`${day()}T00:00:00.000Z`),
      },
    });
    const {
      share,
      url: address,
      link,
    } = await open({
      instructions: '  Clé chez la voisine.\n\n\n\nEau fraîche. ',
      contactName: 'Sam',
      contactPhone: '06 12 34 56 78',
      vetName: null,
    });
    expect(address).toMatch(/\/fr\/garde#[\w-]{43}$/);
    expect(share).toMatchObject({ phase: 'active', lastViewedAt: null });

    const res = await guest('view', { token: link }).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const page = bodyOf<CareShareView>(res);
    expect(page).toMatchObject({
      label: 'Week-end chez Léa',
      phase: 'active',
      today: day(),
      canCheck: true,
      instructions: 'Clé chez la voisine.\n\nEau fraîche.',
      contactPhone: '06 12 34 56 78',
      animals: [
        { id: moka, name: 'Moka', allergies: 'Poulet', hasPhoto: true },
      ],
      notes: [],
    });
    expect(page.cares.map((c) => [c.title, c.day, c.status])).toEqual([
      ['Repas du soir', day(), 'pending'],
      ['Repas du soir', day(1), 'pending'],
    ]);
    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    for (const secret of ['SECRET', userId, owner.email!, rex]) {
      expect(res.text).not.toContain(secret);
    }
    const [seen] = bodyOf<CareShareState[]>(
      await request(url).get(base).set(auth()).expect(200),
    );
    expect(seen.lastViewedAt).not.toBeNull();
    // Le secret n'est ni en base, ni relu.
    expect(JSON.stringify(seen)).not.toContain(link);
    const stored = await prisma.careShare.findUniqueOrThrow({
      where: { id: share.id },
    });
    expect(stored.tokenHash).toBe(hashShareToken(link));
  });

  it('donne la photo d’un animal confié, pas celle d’un autre', async () => {
    const { link } = await open();
    const res = await guest('photo', { token: link, animalId: moka });
    expect(res.body).toEqual({ photo: 'https://img.example.test/moka.jpg' });
    await guest('photo', { token: link, animalId: rex }).expect(404);
  });

  it('un soin coché l’est aussi chez le propriétaire, au nom de la garde et sans points', async () => {
    const { link } = await open();
    const check = (done: boolean) =>
      guest('check', { token: link, itemId: occurrence(repas), done });

    for (const res of [await check(true), await check(true)]) {
      expect(res.status).toBe(200);
      expect(bodyOf<CareGesture>(res)).toMatchObject({
        status: 'done',
        mine: true,
      });
    }
    const agenda = async () =>
      bodyOf<AgendaResult>(
        await request(url)
          .get(`/users/me/agenda?from=${day()}&to=${day()}&animalId=${moka}`)
          .set(auth())
          .expect(200),
      ).items[0];
    expect(await agenda()).toMatchObject({
      status: 'done',
      sitter: { label: 'Week-end chez Léa' },
    });
    expect(await points()).toBe(0);
    expect(await prisma.actionLog.count({ where: { animalId: moka } })).toBe(1);

    expect(bodyOf<CareGesture>(await check(false))).toMatchObject({
      status: 'pending',
      mine: false,
    });
    const undone = await agenda();
    expect(undone.status).toBe('pending');
    expect(undone.sitter).toBeUndefined();
    expect(await prisma.actionLog.count({ where: { animalId: moka } })).toBe(0);
  });

  it('le propriétaire reprend la main : le soin redevient le sien, la garde ne le défait pas', async () => {
    const { link } = await open();
    const itemId = occurrence(repas);
    await guest('check', { token: link, itemId, done: true }).expect(200);
    for (const status of ['pending', 'done']) {
      await request(url)
        .put('/users/me/agenda/occurrences')
        .set(auth())
        .send({
          type: 'routine',
          sourceId: repas,
          scheduledAt: `${day()}T00:00:00.000Z`,
          status,
        })
        .expect(200);
    }
    expect(await points()).toBeGreaterThan(0);
    const [care] = (await view(link)).cares;
    expect(care).toMatchObject({ status: 'done', mine: false });
    const res = await guest('check', { token: link, itemId, done: false });
    expect(res.status).toBe(409);
    expect(bodyOf<Refused>(res).code).toBe('CARE_SHARE_CARE_CHANGED');
    expect(await points()).toBeGreaterThan(0);
  });

  it('refuse un soin d’un autre animal, de demain ou qui n’existe pas', async () => {
    const other = await routine(rex, 'Autre');
    const { link } = await open();
    for (const itemId of [
      occurrence(other),
      occurrence(repas, 1),
      occurrence(repas, -1),
      `routine:${randomUUID()}:${day()}T00:00:00.000Z`,
      `medication:${repas}:${day()}T00:00:00.000Z`,
    ]) {
      await guest('check', { token: link, itemId, done: true }).expect(409);
    }
    await guest('check', {
      token: link,
      itemId: `vet_appointment:${repas}:${day()}T00:00:00.000Z`,
      done: true,
    }).expect(400);
    expect(await prisma.notificationEvent.count({ where: { userId } })).toBe(0);
  });

  it('lien en lecture seule, garde à venir : rien ne se coche', async () => {
    const readOnly = await open({ canCheck: false });
    const later = await open({ startsOn: day(1), endsOn: day(2) });
    expect((await view(later.link)).phase).toBe('upcoming');
    const codes = await Promise.all(
      [readOnly, later].map(async ({ link }) => {
        const res = await guest('check', {
          token: link,
          itemId: occurrence(repas),
          done: true,
        });
        return [res.status, bodyOf<Refused>(res).code];
      }),
    );
    expect(codes).toEqual([
      [403, 'CARE_SHARE_READ_ONLY'],
      [409, 'CARE_SHARE_NOT_STARTED'],
    ]);
  });

  it('un mot prévient le propriétaire, sans plus d’un e-mail par demi-heure', async () => {
    push.mockResolvedValue({ sent: 0, failed: 0, removed: 0 });
    const { link } = await open();
    const note = 'Tout va bien.\nVoir www.exemple.test <b>';
    await guest('notes', { token: link, note, animalId: moka }).expect(201);
    await settled();
    await guest('notes', { token: link, note: 'Encore un mot' }).expect(201);
    await settled();
    expect(push).toHaveBeenCalledTimes(2);
    expect(push.mock.calls[0]).toEqual([
      userId,
      expect.objectContaining({
        title: 'Un mot de la garde « Week-end chez Léa »',
        body: 'Moka : Tout va bien. Voir www.exemple.test <b>',
      }),
    ]);
    expect(mail).toHaveBeenCalledTimes(1);
    const [[sent]] = mail.mock.calls as [[{ html: string; text: string }]];
    expect(sent.html).toContain('&lt;b&gt;');
    expect(sent.text).not.toContain('www.exemple.test');
    expect(sent.text).toContain('/fr/mes-animaux/garde');

    const [share] = bodyOf<CareShareState[]>(
      await request(url).get(base).set(auth()),
    );
    expect(share.notes.map((n) => [n.note, n.animalId])).toEqual([
      ['Encore un mot', null],
      [note, moka],
    ]);
    await guest('notes', { token: link, note: ' \n ' }).expect(400);
    await guest('notes', { token: link, note: 'x', animalId: rex }).expect(404);
  });

  it('borne les mots d’une journée, même envoyés ensemble', async () => {
    const { link, share } = await open();
    await prisma.careShareEntry.createMany({
      data: Array.from({ length: MAX_NOTES_PER_DAY - 1 }, () => ({
        shareId: share.id,
        kind: 'note',
        note: 'x',
      })),
    });
    const sent = await Promise.all(
      [1, 2, 3].map(() => guest('notes', { token: link, note: 'y' })),
    );
    expect(sent.map((r) => r.status).sort()).toEqual([201, 429, 429]);
    await settled();
  });

  it('arrêté, terminé ou renouvelé : l’ancien lien ne montre plus rien', async () => {
    const stopped = await open();
    await request(url)
      .post(`${base}/${stopped.share.id}/revoke`)
      .set(auth())
      .expect(200);
    for (const [path, body] of [
      ['view', {}],
      ['photo', { animalId: moka }],
      ['check', { itemId: occurrence(repas), done: true }],
      ['notes', { note: 'x' }],
    ] as const) {
      const res = await guest(path, { token: stopped.link, ...body });
      expect([path, res.status, bodyOf<Refused>(res).code]).toEqual([
        path,
        404,
        'CARE_SHARE_UNKNOWN',
      ]);
    }
    await request(url)
      .post(`${base}/${stopped.share.id}/link`)
      .set(auth())
      .expect(409);

    const moved = await open();
    const renewed = bodyOf<{ url: string }>(
      await request(url)
        .post(`${base}/${moved.share.id}/link`)
        .set(auth())
        .expect(200),
    );
    await guest('view', { token: moved.link }).expect(404);
    const link = renewed.url.split('#')[1];
    await view(link);

    await prisma.careShare.update({
      where: { id: moved.share.id },
      data: {
        startsAt: new Date(Date.now() - 2 * DAY_MS),
        endsAt: new Date(Date.now() - 1000),
      },
    });
    const ended = await guest('view', { token: link }).expect(410);
    expect(bodyOf<Refused>(ended).code).toBe('CARE_SHARE_ENDED');
  });

  it('se modifie sans changer de lien ; un animal retiré ou archivé disparaît', async () => {
    const { link, share } = await open({ animalIds: [moka, rex] });
    expect((await view(link)).animals).toHaveLength(2);
    const patch = (body: object, t = token) =>
      request(url).patch(`${base}/${share.id}`).set(auth(t)).send(body);
    const updated = bodyOf<CareShareState>(
      await patch({ animalIds: [moka], endsOn: day(10), instructions: null }),
    );
    expect(updated).toMatchObject({
      endsOn: day(10),
      startsOn: day(),
      instructions: null,
      animals: [{ name: 'Moka' }],
    });
    expect((await view(link)).animals.map((a) => a.name)).toEqual(['Moka']);
    await prisma.animal.update({
      where: { id: moka },
      data: { archivedAt: new Date() },
    });
    expect(await view(link)).toMatchObject({ animals: [], cares: [] });
    await patch({ endsOn: day(90) }).expect(400);
    await patch({ label: null }).expect(400);
  });

  it('chacun ne gère que ses gardes et n’y met que ses animaux', async () => {
    const stranger = await register();
    const theirs = await animal(stranger.id, 'Autre');
    await create({ animalIds: [moka, theirs] }).expect(404);
    const { share } = await open();
    const mine = `${base}/${share.id}`;
    const as = auth(stranger.token);
    await request(url).patch(mine).set(as).send({ label: 'x' }).expect(404);
    await request(url).post(`${mine}/link`).set(as).expect(404);
    await request(url).post(`${mine}/revoke`).set(as).expect(404);
    await request(url).delete(mine).set(as).expect(404);
    expect((await request(url).get(base).set(as)).body).toEqual([]);
    await request(url).get(base).expect(401);
    await request(url).delete(mine).set(auth()).expect(204);
    expect(await prisma.careShare.count({ where: { userId } })).toBe(0);
  });

  it('un invité crée d’abord un compte ; période et nombre de liens sont bornés', async () => {
    const visitor = await register({ isGuest: true, email: null });
    const refused = await create({}, visitor.token).expect(403);
    expect(refused.body).toMatchObject({
      code: 'GUEST_ACCOUNT',
      action: 'care_share',
    });
    for (const period of [
      { startsOn: day(3), endsOn: day(1) },
      { startsOn: day(-1), endsOn: day(1) },
      { startsOn: day(), endsOn: day(60) },
      { startsOn: day(400), endsOn: day(401) },
    ]) {
      const res = await create(period).expect(400);
      expect(bodyOf<Refused>(res).code).toBe('CARE_SHARE_PERIOD');
    }
    await create({ startsOn: '2027-02-31' }).expect(400);
    await create({ endsOn: day(59) }).expect(201);
    await prisma.careShare.createMany({
      data: Array.from({ length: MAX_OPEN_SHARES - 2 }, () => ({
        userId,
        tokenHash: randomUUID(),
        label: 'x',
        startsAt: new Date(),
        endsAt: new Date(Date.now() + DAY_MS),
      })),
    });
    const both = await Promise.all([create(), create()]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('les gardes finies depuis 90 jours sont effacées, l’export garde les autres', async () => {
    const { share } = await open();
    const old = await open();
    const ended = maintenanceCutoffs(new Date()).careSharesBefore;
    expect(CARE_SHARE_RETENTION_DAYS).toBe(90);
    await prisma.careShare.update({
      where: { id: old.share.id },
      data: {
        startsAt: new Date(ended.getTime() - 2 * DAY_MS),
        endsAt: new Date(ended.getTime() - DAY_MS),
      },
    });
    await app.get(MaintenanceService).runOnce();
    const left = await prisma.careShare.findMany({ where: { userId } });
    expect(left.map((s) => s.id)).toEqual([share.id]);
  });

  it('jeton mal formé ou inconnu : jamais de détail', async () => {
    await guest('view', { token: 'x' }).expect(400);
    await guest('view', { token: 'a'.repeat(43) }).expect(404);
    await guest('view', {}).expect(400);
  });
});
