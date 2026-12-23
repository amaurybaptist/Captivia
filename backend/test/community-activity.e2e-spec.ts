import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';
import sharpModule = require('sharp');
import { AppModule } from '../src/app.module';
import { CacheModule } from '../src/cache/cache.module';
import { TestCacheModule } from './test-cache.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import {
  AuthRateLimitGuard,
  GuestCreationRateLimitGuard,
  RateLimitGuard,
} from '../src/common/guards/rate-limit.guard';
import { MailService } from '../src/mail/mail.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { PushDispatcher } from '../src/notifications/push-dispatcher';
import { CommunityActivityService } from '../src/community/community-activity.service';
import type { ActivityView } from '../src/community/community-activity.service';
import { CommunityAlertsService } from '../src/community/community-alerts.service';
import { COMMUNITY_RULES_VERSION } from '../src/community/community.constants';
import {
  bodyOf,
  AuthBody,
  CommunityPostBody,
  ErrorBody,
  IdBody,
  Page,
  UrlBody,
} from './utils/http';

jest.setTimeout(180000);

const sharp = sharpModule as unknown as typeof sharpModule.default;
const DAY_MS = 24 * 60 * 60 * 1000;
const STATEMENT = 'Explication donnée au membre concerné.';

interface Account {
  email: string;
  token: string;
  userId: string;
  handle: string;
}

interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Page d'une file de modération (décalage). */
interface Queue<T> {
  items: T[];
  nextOffset: number | null;
}

interface PostBody extends CommunityPostBody {
  body: string;
  commentCount: number;
  editedAt: string | null;
  operatorView?: boolean;
  comments: { items: { id: string; body: string }[] };
}

interface Counts {
  reports: number;
  members: number;
  hidden: number;
  appeals: number;
}

/**
 * Communauté, seconde partie : activité et notifications push, modification, recherche, compteurs,
 * signalement d'un membre, alertes aux opérateurs, équité des décisions et des recours.
 */
describe('Communauté : activité, modification, modération des membres (E2E)', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  let send: jest.SpyInstance;
  let push: jest.SpyInstance;
  let mediaDir: string;
  const prevEnv = { ...process.env };
  const tag = `${Date.now() % 1_000_000}${Math.floor(Math.random() * 1000)}`;
  const emails: string[] = [];
  let n = 0;
  const http = () => request(url);
  const bearer = (a: { token: string }) => ({
    Authorization: `Bearer ${a.token}`,
  });

  async function member(
    name: string,
    opts: { ageDays?: number; locale?: string } = {},
  ): Promise<Account> {
    const email = `activity-${name}-${tag}-${n++}@captivia.local`;
    const res = await http()
      .post('/auth/register')
      .send({
        email,
        password: 'Activity123!xx',
        locale: opts.locale ?? 'fr',
        acceptTerms: true,
        ageConfirmed: true,
      })
      .expect(201);
    emails.push(email);
    const a = {
      email,
      token: bodyOf<AuthBody>(res).accessToken,
      userId: bodyOf<AuthBody>(res).user.id,
      handle: `${name}${tag}${n++}`.slice(0, 30),
    };
    await prisma.user.update({
      where: { id: a.userId },
      data: {
        emailVerifiedAt: new Date(),
        createdAt: new Date(Date.now() - (opts.ageDays ?? 30) * DAY_MS),
      },
    });
    await http()
      .post('/community/profile')
      .set(bearer(a))
      .send({
        handle: a.handle,
        acceptRules: true,
        rulesVersion: COMMUNITY_RULES_VERSION,
      })
      .expect(201);
    return a;
  }

  async function operator(name: string): Promise<Account> {
    const op = await member(name);
    await prisma.user.update({
      where: { id: op.userId },
      data: { role: 'OPERATOR' },
    });
    return op;
  }

  async function upload(a: Account) {
    const image = await sharp({
      create: {
        width: 64,
        height: 48,
        channels: 3,
        background: { r: 9, g: 80, b: 40 },
      },
    })
      .jpeg()
      .toBuffer();
    return bodyOf<IdBody & UrlBody>(
      await http()
        .post('/community/media')
        .set(bearer(a))
        .attach('file', image, {
          filename: 'a.jpg',
          contentType: 'image/jpeg',
        })
        .expect(201),
    );
  }

  async function question(a: Account, body: string): Promise<PostBody> {
    return bodyOf<PostBody>(
      await http()
        .post('/community/posts')
        .set(bearer(a))
        .send({ type: 'QUESTION', body })
        .expect(201),
    );
  }

  async function photo(a: Account, body: string): Promise<PostBody> {
    const media = await upload(a);
    return bodyOf<PostBody>(
      await http()
        .post('/community/posts')
        .set(bearer(a))
        .send({ type: 'PHOTO', body, mediaIds: [media.id] })
        .expect(201),
    );
  }

  async function reply(
    a: Account,
    postId: string,
    body: string,
    parentId?: string,
  ): Promise<string> {
    return bodyOf<IdBody>(
      await http()
        .post(`/community/posts/${postId}/comments`)
        .set(bearer(a))
        .send({ body, ...(parentId ? { parentId } : {}) })
        .expect(201),
    ).id;
  }

  const post = (a: Account, route: string, body: object = {}) =>
    http().post(`/community${route}`).set(bearer(a)).send(body);
  const patch = (a: Account, route: string, body: object) =>
    http().patch(`/community${route}`).set(bearer(a)).send(body);
  async function get<T>(a: Account, route: string, status = 200): Promise<T> {
    return bodyOf<T>(
      await http().get(`/community${route}`).set(bearer(a)).expect(status),
    );
  }

  const activity = async (a: Account) =>
    (await get<Page<ActivityView>>(a, '/me/notifications?limit=50')).items;
  const unread = async (a: Account) =>
    (await get<{ count: number }>(a, '/me/notifications/unread')).count;

  const mailsTo = (email: string, subject?: RegExp) =>
    (send.mock.calls as Array<[Mail]>)
      .map((c) => c[0])
      .filter((m) => m.to === email && (!subject || subject.test(m.subject)));

  beforeAll(async () => {
    mediaDir = mkdtempSync(path.join(tmpdir(), 'captivia-activity-e2e-'));
    Object.assign(process.env, {
      MEDIA_LOCAL_DIR: mediaDir,
      MEDIA_DRIVER: 'local',
      COMMUNITY_ENABLED: 'true',
      COMMUNITY_HIDE_THRESHOLD: '3',
      COMMUNITY_POSTS_PER_HOUR: '1000',
      COMMUNITY_COMMENTS_PER_MINUTE: '1000',
      COMMUNITY_UPLOADS_PER_HOUR: '1000',
      FRONTEND_URL: 'https://app.captivia.example',
    });
    delete process.env.MEDIA_PUBLIC_BASE_URL;
    delete process.env.COMMUNITY_REPORT_MIN_ACCOUNT_AGE_DAYS;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideModule(CacheModule)
      .useModule(TestCacheModule)
      .overrideGuard(AuthRateLimitGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(GuestCreationRateLimitGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RateLimitGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    prisma = app.get(PrismaService);
    send = jest
      .spyOn(app.get(MailService), 'send')
      .mockResolvedValue({ sent: true, simulated: true, attempts: 1 });
    push = jest
      .spyOn(app.get(PushDispatcher), 'deliver')
      .mockResolvedValue({ sent: 1, failed: 0, removed: 0 });
  });

  afterAll(async () => {
    process.env = { ...prevEnv };
    if (prisma) {
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
    }
    if (app) await app.close();
    rmSync(mediaDir, { recursive: true, force: true });
  });

  // ---------------------------------------------------------------------------
  describe('activité', () => {
    it('regroupe les réponses d’une publication, puis repart à un après lecture', async () => {
      const [ann, ben, cleo] = [
        await member('ann'),
        await member('ben'),
        await member('cleo'),
      ];
      const q = await question(ann, 'Mon gecko refuse les grillons.');
      await reply(ben, q.id, 'Depuis combien de temps ?');
      await reply(cleo, q.id, 'Essayez les blattes.');

      const [row, ...rest] = await activity(ann);
      expect(rest).toHaveLength(0);
      expect(row).toMatchObject({
        kind: 'comment',
        count: 2,
        read: false,
        actor: { handle: cleo.handle },
        excerpt: 'Essayez les blattes.',
        post: {
          id: q.id,
          type: 'QUESTION',
          excerpt: 'Mon gecko refuse les grillons.',
        },
      });
      // Jamais d'adresse ni d'identifiant de compte dans la réponse.
      const raw = JSON.stringify(row);
      for (const a of [ann, ben, cleo]) {
        expect(raw).not.toContain(a.email);
        expect(raw).not.toContain(a.userId);
      }
      expect(await unread(ann)).toBe(1);

      const read = await post(ann, '/me/notifications/read', {}).expect(200);
      expect(bodyOf<{ count: number }>(read).count).toBe(0);
      expect((await activity(ann))[0]).toMatchObject({ read: true, count: 2 });

      await reply(ben, q.id, 'Et la température ?');
      expect((await activity(ann))[0]).toMatchObject({
        read: false,
        count: 1,
        actor: { handle: ben.handle },
      });
      // Répondre à sa propre publication ne prévient personne.
      await reply(ann, q.id, 'Trente degrés au point chaud.');
      expect((await activity(ann))[0].count).toBe(1);
      expect(await activity(ben)).toHaveLength(0);
    });

    it('réponse à une réponse : prévient son auteur et celui de la publication, une fois chacun', async () => {
      const [ann, ben, cleo] = [
        await member('ann'),
        await member('ben'),
        await member('cleo'),
      ];
      const q = await question(ann, 'Quel substrat ?');
      const root = await reply(ben, q.id, 'Fibre de coco.');
      await reply(cleo, q.id, 'Pareil ici.', root);
      expect((await activity(ben)).map((r) => r.kind)).toEqual(['reply']);
      expect(await activity(ann)).toMatchObject([
        { kind: 'comment', count: 2 },
      ]);
      // L'autrice de la publication répond à sa propre réponse : cleo n'est pas concernée.
      const own = await reply(ann, q.id, 'Merci à tous.');
      await reply(cleo, q.id, 'Avec plaisir.', own);
      const kinds = (await activity(ann)).map((r) => r.kind).sort();
      expect(kinds).toEqual(['comment', 'reply']);
    });

    it('« j’aime » : aimer, retirer puis aimer de nouveau ne compte qu’une fois', async () => {
      const [ann, ben, cleo] = [
        await member('ann'),
        await member('ben'),
        await member('cleo'),
      ];
      const p = await photo(ann, 'Au soleil');
      const like = (a: Account) =>
        http().put(`/community/posts/${p.id}/like`).set(bearer(a)).expect(200);
      const unlike = (a: Account) =>
        http()
          .delete(`/community/posts/${p.id}/like`)
          .set(bearer(a))
          .expect(200);
      await like(ben);
      await like(ben);
      expect(await activity(ann)).toMatchObject([
        { kind: 'like', count: 1, actor: { handle: ben.handle } },
      ]);
      await like(cleo);
      expect((await activity(ann))[0].count).toBe(2);
      await unlike(cleo);
      expect((await activity(ann))[0]).toMatchObject({
        count: 1,
        actor: { handle: ben.handle },
      });
      await unlike(ben);
      expect(await activity(ann)).toHaveLength(0);
      // Aimer sa propre publication ne prévient personne.
      await like(ann);
      expect(await activity(ann)).toHaveLength(0);
    });

    it('réponse utile et décision de modération apparaissent ; un blocage efface l’activité', async () => {
      const [ann, ben, op] = [
        await member('ann'),
        await member('ben'),
        await operator('opact'),
      ];
      const q = await question(ann, 'Combien de lux ?');
      const answer = await reply(ben, q.id, 'Regardez l’indice UV.');
      await http()
        .put(`/community/comments/${answer}/helpful`)
        .set(bearer(ann))
        .expect(200);
      expect(await activity(ben)).toMatchObject([
        { kind: 'helpful', actor: { handle: ann.handle } },
      ]);
      await post(op, `/moderation/posts/${q.id}/hide`, {
        reason: 'OTHER',
        statement: STATEMENT,
      }).expect(200);
      const [decision] = await activity(ann);
      expect(decision).toMatchObject({
        kind: 'moderation',
        actor: null,
        decision: { action: 'HIDE', targetType: 'POST', appealStatus: 'NONE' },
      });
      // Publication masquée : son activité ne mène plus nulle part pour les autres.
      expect(await activity(ben)).toHaveLength(0);
      expect(await unread(ben)).toBe(0);

      await http()
        .put(`/community/blocks/${ben.handle}`)
        .set(bearer(ann))
        .expect(200);
      expect((await activity(ann)).map((r) => r.kind)).toEqual(['moderation']);
    });

    it('supprimer une réponse garde la ligne qui en regroupe d’autres', async () => {
      const [ann, ben, cleo] = [
        await member('ann'),
        await member('ben'),
        await member('cleo'),
      ];
      const q = await question(ann, 'Quelle hygrométrie ?');
      await reply(ben, q.id, 'Soixante pour cent.');
      const last = await reply(cleo, q.id, 'Je me suis trompée.');
      await http()
        .delete(`/community/comments/${last}`)
        .set(bearer(cleo))
        .expect(204);
      expect(await activity(ann)).toMatchObject([
        {
          count: 1,
          actor: { handle: ben.handle },
          excerpt: 'Soixante pour cent.',
        },
      ]);
    });

    it('préférences : modifiables pendant une suspension, et respectées', async () => {
      const [ann, ben] = [await member('ann'), await member('ben')];
      const profile = bodyOf<Record<string, unknown>>(
        await patch(ann, '/profile', { notifyReplies: false }).expect(200),
      );
      expect(profile).toMatchObject({
        notifyReplies: false,
        notifyReactions: true,
        notifyPush: false,
      });
      const q = await question(ann, 'Une question sans bruit');
      await reply(ben, q.id, 'Une réponse discrète');
      expect(await activity(ann)).toHaveLength(0);

      await prisma.user.update({
        where: { id: ann.userId },
        data: { communitySuspendedUntil: new Date(Date.now() + DAY_MS) },
      });
      await patch(ann, '/profile', { notifyReplies: true }).expect(200);
      await patch(ann, '/profile', { handle: 'autre_pseudo' }).expect(403);
      // `null` d'un client approximatif : rien ne change, et surtout pas une erreur 500.
      const kept = await patch(ann, '/profile', {
        handle: null,
        notifyReplies: null,
        notifyReactions: null,
        notifyPush: null,
      }).expect(200);
      expect(kept.body).toMatchObject({
        handle: ann.handle,
        notifyReplies: true,
        notifyReactions: true,
        notifyPush: false,
      });
    });

    it('push facultatif : une seule notification par conversation non lue, dans la langue du membre', async () => {
      const ann = await member('ann', { locale: 'de' });
      const [ben, cleo] = [await member('ben'), await member('cleo')];
      const q = await question(ann, 'Welche Lampe?');
      const settled = () => app.get(CommunityActivityService).settled();
      push.mockClear();
      await reply(ben, q.id, 'Avant activation');
      await settled();
      expect(push).not.toHaveBeenCalled();

      await patch(ann, '/profile', { notifyPush: true }).expect(200);
      // Plage choisie qui couvre les 24 h (elle passe minuit) : le test ne dépend pas de l'heure.
      // « 00:00 → 23:59 » vaut absence de réglage, donc silence de 22 h à 8 h.
      await prisma.notificationPreference.upsert({
        where: { userId: ann.userId },
        create: {
          userId: ann.userId,
          types: {},
          schedule: { start: '00:01', end: '00:00' },
        },
        update: { schedule: { start: '00:01', end: '00:00' } },
      });
      await post(ann, '/me/notifications/read').expect(200);
      await reply(ben, q.id, 'Eine UVB-Lampe.');
      await reply(cleo, q.id, 'Dazu einen Strahler.');
      await settled();
      expect(push).toHaveBeenCalledTimes(1);
      const [userId, payload] = push.mock.calls[0] as [
        string,
        { title: string; body: string; data: Record<string, unknown> },
      ];
      expect(userId).toBe(ann.userId);
      expect(payload).toMatchObject({
        title: `@${ben.handle} hat auf Ihren Beitrag geantwortet`,
        body: 'Eine UVB-Lampe.',
        data: { communityPostId: q.id, locale: 'de' },
      });

      // Publication ouverte : la conversation est lue, la réponse suivante sonne de nouveau.
      push.mockClear();
      const seen = await post(ann, '/me/notifications/read', {
        postId: q.id,
      }).expect(200);
      expect(bodyOf<{ count: number }>(seen).count).toBe(0);
      const answer = await reply(cleo, q.id, 'Et une minuterie.');
      await settled();
      expect(push).toHaveBeenCalledTimes(1);

      // « J'aime » et réponse utile : la page Activité, jamais le téléphone (c'est écrit au profil).
      push.mockClear();
      await patch(cleo, '/profile', { notifyPush: true }).expect(200);
      await http()
        .put(`/community/comments/${answer}/helpful`)
        .set(bearer(ann))
        .expect(200);
      await http()
        .put(`/community/posts/${q.id}/like`)
        .set(bearer(ben))
        .expect(200);
      await settled();
      expect((await activity(cleo)).map((a) => a.kind)).toEqual(['helpful']);
      expect(push).not.toHaveBeenCalled();

      // Hors des heures choisies : l'activité est enregistrée, le téléphone reste silencieux.
      push.mockClear();
      const hour = new Date().getUTCHours();
      const at = (h: number) => `${String((h + 24) % 24).padStart(2, '0')}:00`;
      await prisma.notificationPreference.update({
        where: { userId: ann.userId },
        data: {
          timeZone: 'UTC',
          schedule: { start: at(hour + 6), end: at(hour + 7) },
        },
      });
      await post(ann, '/me/notifications/read').expect(200);
      await reply(ben, q.id, 'Noch eine Idee.');
      await settled();
      expect(push).not.toHaveBeenCalled();
      expect(await unread(ann)).toBe(1);
    });

    it('purge : 90 jours après la dernière nouveauté ; départ : plus aucune trace', async () => {
      const [ann, ben] = [await member('ann'), await member('ben')];
      const [old, recent] = [
        await question(ann, 'Ancienne question'),
        await question(ann, 'Question récente'),
      ];
      await reply(ben, old.id, 'Une vieille réponse');
      await reply(ben, recent.id, 'Une réponse récente');
      await prisma.$executeRaw`
        UPDATE "CommunityNotification" SET "updatedAt" = now() - interval '91 days'
        WHERE "postId" = ${old.id}`;
      const res = await app.get(MaintenanceService).runOnce();
      expect(res.deleted.communityNotifications).toBeGreaterThanOrEqual(1);
      expect((await activity(ann)).map((r) => r.post?.id)).toEqual([recent.id]);
      await http().delete('/community/profile').set(bearer(ben)).expect(204);
      expect(
        await prisma.communityNotification.count({
          where: { OR: [{ userId: ben.userId }, { actorId: ben.userId }] },
        }),
      ).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  describe('modification, recherche, compteurs', () => {
    it('modifie le texte et les descriptions ; « modifié » n’apparaît que si le texte change', async () => {
      const [ann, ben] = [await member('ann'), await member('ben')];
      const p = await photo(ann, 'Mon geko');
      await patch(ben, `/posts/${p.id}`, { body: 'Piraté' }).expect(404);
      const same = bodyOf<PostBody>(
        await patch(ann, `/posts/${p.id}`, { body: ' Mon geko ' }).expect(200),
      );
      expect(same.editedAt).toBeNull();
      const edited = bodyOf<PostBody>(
        await patch(ann, `/posts/${p.id}`, {
          body: 'Mon gecko',
          mediaAlts: ['Un gecko sur une branche'],
        }).expect(200),
      );
      expect(edited.body).toBe('Mon gecko');
      expect(edited.media[0].alt).toBe('Un gecko sur une branche');
      expect(edited.editedAt).not.toBeNull();
      // Une question garde un texte ; une réponse aussi, même faite de caractères invisibles.
      const q = await question(ann, 'Une question');
      const empty = await patch(ann, `/posts/${q.id}`, { body: '\u2800' });
      expect(empty.status).toBe(400);
      expect(bodyOf<ErrorBody>(empty).code).toBe('COMMUNITY_BODY_REQUIRED');
      await post(ann, `/posts/${q.id}/comments`, {
        body: '\u200b\u200b',
      }).expect(400);
    });

    it('signalé ou masqué : plus modifiable ; modifié : l’avis précédent ne vaut plus', async () => {
      const [ann, ben, op] = [
        await member('ann'),
        await member('ben'),
        await operator('opedit'),
      ];
      const p = await photo(ann, 'Version signalée');
      await post(ben, `/posts/${p.id}/report`, { reason: 'SPAM' }).expect(200);
      const locked = await patch(ann, `/posts/${p.id}`, { body: 'Maquillée' });
      expect(locked.status).toBe(409);
      expect(bodyOf<ErrorBody>(locked).code).toBe('COMMUNITY_EDIT_LOCKED');

      await post(op, `/moderation/posts/${p.id}/dismiss`, {
        statement: STATEMENT,
      }).expect(200);
      const again = () =>
        post(ben, `/posts/${p.id}/report`, { reason: 'HATE' }).expect(200);
      // Inchangée depuis la décision : le même compte ne la remet pas dans la file.
      expect(
        bodyOf<{ alreadyReported: boolean }>(await again()).alreadyReported,
      ).toBe(true);
      await patch(ann, `/posts/${p.id}`, { body: 'Nouvelle version' }).expect(
        200,
      );
      expect(
        (await prisma.communityPost.findUnique({ where: { id: p.id } }))!
          .reviewedAt,
      ).toBeNull();
      expect(
        bodyOf<{ alreadyReported: boolean }>(await again()).alreadyReported,
      ).toBe(false);
      const row = await prisma.communityReport.findFirst({
        where: { reporterId: ben.userId },
      });
      expect(row).toMatchObject({
        status: 'OPEN',
        reason: 'HATE',
        decisionId: null,
        targetType: 'POST',
        targetId: p.id,
      });
    });

    it('recherche : tous les mots, dans le texte, le pseudo ou l’espèce', async () => {
      const ann = await member(`zelie`);
      const word = `xylophone${tag}`;
      const a = await question(ann, `Un ${word} pour mon pogona`);
      const b = await question(ann, `Un autre ${word}`);
      const found = async (q: string) =>
        (
          await get<Page<IdBody>>(ann, `/posts?q=${encodeURIComponent(q)}`)
        ).items.map((p) => p.id);
      expect(await found(word.toUpperCase())).toEqual([b.id, a.id]);
      expect(await found(`pogona ${word}`)).toEqual([a.id]);
      expect(await found(`@${ann.handle}`)).toEqual([b.id, a.id]);
      expect(await found(`${word} introuvable`)).toEqual([]);
      await get(ann, '/posts?q=x', 400);
      // Ni joker SQL, ni caractère que la base refuse.
      for (const literal of ['__', '%%', `xylo%${tag}`, '\\\\']) {
        expect(await found(literal)).toEqual([]);
      }
      await get(ann, `/posts?q=${encodeURIComponent(`\0${word}`)}`, 400);
      const c = await question(ann, `Une remise de 20% sur un ${word}_c`);
      expect(await found(`${word}_`)).toEqual([c.id]);
      expect(await found(`20% ${word}`)).toEqual([c.id]);
    });

    it('le compteur de réponses ne compte que ce que le lecteur peut lire', async () => {
      const [ann, ben, cleo, op] = [
        await member('ann'),
        await member('ben'),
        await member('cleo'),
        await operator('opcount'),
      ];
      const q = await question(ann, 'Vous me lisez ?');
      const root = await reply(ben, q.id, 'Oui');
      await reply(cleo, q.id, 'Oui aussi', root);
      const count = async (a: Account) =>
        (await get<PostBody>(a, `/posts/${q.id}`)).commentCount;
      expect(await count(cleo)).toBe(2);
      // Réponse masquée : elle et ses réponses disparaissent, le compteur aussi.
      await post(op, `/moderation/comments/${root}/hide`, {
        reason: 'OTHER',
        statement: STATEMENT,
      }).expect(200);
      expect(await count(ann)).toBe(0);
      await post(op, `/moderation/comments/${root}/restore`, {
        statement: STATEMENT,
      }).expect(200);
      await http()
        .put(`/community/blocks/${cleo.handle}`)
        .set(bearer(ann))
        .expect(200);
      expect(await count(ann)).toBe(1);
    });

    it('supprimer une publication ne rend pas de quota', async () => {
      const ann = await member('ann');
      process.env.COMMUNITY_POSTS_PER_HOUR = '2';
      try {
        for (const body of ['Un', 'Deux']) {
          const p = await question(ann, body);
          await http()
            .delete(`/community/posts/${p.id}`)
            .set(bearer(ann))
            .expect(204);
        }
        await post(ann, '/posts', { type: 'QUESTION', body: 'Trois' }).expect(
          429,
        );
      } finally {
        process.env.COMMUNITY_POSTS_PER_HOUR = '1000';
      }
    });
  });

  // ---------------------------------------------------------------------------
  describe('signalement et modération d’un membre', () => {
    it('signaler un membre : file dédiée, suivi, e-mail de suite', async () => {
      const [ann, ben, op] = [
        await member('ann', { locale: 'es' }),
        await member('ben'),
        await operator('opmem'),
      ];
      const report = (body = { reason: 'IMPERSONATION' }) =>
        post(ann, `/users/${ben.handle}/report`, body);
      await post(ann, `/users/${ann.handle}/report`, {
        reason: 'SPAM',
      }).expect(400);
      await post(ann, `/users/personne_${tag}/report`, {
        reason: 'SPAM',
      }).expect(404);
      // Bloquer un membre n'empêche pas de le signaler.
      await http()
        .put(`/community/blocks/${ben.handle}`)
        .set(bearer(ann))
        .expect(200);
      expect((await report().expect(200)).body).toEqual({
        reported: true,
        alreadyReported: false,
      });
      expect((await report().expect(200)).body).toMatchObject({
        alreadyReported: true,
      });

      const members = await get<
        Queue<{ handle: string; reasons: object; isMe: boolean }>
      >(op, '/moderation/members');
      const item = members.items.find((m) => m.handle === ben.handle);
      expect(item).toMatchObject({
        openReports: 1,
        reasons: { IMPERSONATION: 1 },
        isMe: false,
      });
      expect(JSON.stringify(item)).not.toContain(ben.userId);

      send.mockClear();
      const reset = bodyOf<{ id: string; handle: string }>(
        await post(op, `/moderation/users/${ben.handle}/handle/reset`, {
          reason: 'IMPERSONATION',
          statement: STATEMENT,
        }).expect(200),
      );
      expect(reset.handle).toMatch(/^membre_[a-z2-9]{6}$/);
      expect(mailsTo(ann.email)[0].text).toContain(
        'ha tomado una medida respecto a este miembro',
      );
      expect(mailsTo(ben.email)[0].text).toContain(
        'Votre pseudo a été remplacé',
      );
      const mine = await get<Page<Record<string, unknown>>>(ann, '/me/reports');
      expect(mine.items[0]).toMatchObject({
        targetType: 'USER',
        targetHandle: reset.handle,
        status: 'ACTIONED',
        decision: { action: 'HIDE' },
      });

      // L'ancien pseudo n'est à personne, pas même à son ancien titulaire…
      const retake = await patch(ben, '/profile', { handle: ben.handle });
      expect(retake.status).toBe(409);
      // … jusqu'à un recours accueilli, même déposé le dernier jour et tranché bien après.
      const hold = {
        where: { handleKey: ben.handle.toLowerCase() },
      };
      await prisma.communityHandleHold.update({
        ...hold,
        data: { expiresAt: new Date(Date.now() + 60_000) },
      });
      await post(ben, `/me/decisions/${reset.id}/appeal`, {
        text: 'Ce pseudo est le mien depuis longtemps.',
      }).expect(201);
      expect(
        (
          await prisma.communityHandleHold.findUniqueOrThrow(hold)
        ).expiresAt.getTime(),
      ).toBeGreaterThan(Date.now() + 90 * DAY_MS);
      await post(
        await operator('opmem2'),
        `/moderation/appeals/${reset.id}/resolve`,
        { outcome: 'REVERSED', statement: STATEMENT },
      ).expect(200);
      expect(
        (await get<{ profile: { handle: string } }>(ben, '/profile')).profile
          .handle,
      ).toBe(ben.handle);
    });

    it('retirer un avatar : fichier effacé, membre prévenu, aucun avatar à retirer ensuite', async () => {
      const [ann, op] = [await member('ann'), await operator('opava')];
      const media = await upload(ann);
      await patch(ann, '/profile', { avatarMediaId: media.id }).expect(200);
      const remove = () =>
        post(op, `/moderation/users/${ann.handle}/avatar/remove`, {
          reason: 'NUDITY',
          statement: STATEMENT,
        });
      send.mockClear();
      await remove().expect(200);
      expect(mailsTo(ann.email)[0].text).toContain('Votre avatar a été retiré');
      expect(
        await prisma.communityMedia.count({ where: { id: media.id } }),
      ).toBe(0);
      expect(
        (await get<{ avatarUrl: string | null }>(op, `/users/${ann.handle}`))
          .avatarUrl,
      ).toBeNull();
      await remove().expect(404);
    });

    it('un pseudo insultant est refusé avec un code propre', async () => {
      const ann = await member('ann');
      const res = await patch(ann, '/profile', { handle: `salope_${tag}` });
      expect(res.status).toBe(400);
      expect(bodyOf<ErrorBody>(res).code).toBe('HANDLE_OFFENSIVE');
    });
  });

  // ---------------------------------------------------------------------------
  describe('équité des décisions', () => {
    it('aucune décision sur son propre contenu, son compte ou son recours', async () => {
      const [op, other] = [await operator('opown'), await operator('opown2')];
      const p = await photo(op, 'Photo d’opérateur');
      const decision = { reason: 'OTHER', statement: STATEMENT };
      for (const [route, body] of [
        [`posts/${p.id}/hide`, decision],
        [`posts/${p.id}/restore`, { statement: STATEMENT }],
        [`posts/${p.id}/dismiss`, { statement: STATEMENT }],
        [`posts/${p.id}/delete`, decision],
        [`users/${op.handle}/suspend`, { ...decision, days: 1 }],
        [`users/${op.handle}/unsuspend`, { statement: STATEMENT }],
        [`users/${op.handle}/dismiss`, { statement: STATEMENT }],
      ] as const) {
        const res = await post(op, `/moderation/${route}`, body);
        expect({ route, status: res.status }).toEqual({ route, status: 403 });
        expect(bodyOf<ErrorBody>(res).code).toBe('COMMUNITY_OWN_CASE');
      }
      const hide = bodyOf<IdBody>(
        await post(other, `/moderation/posts/${p.id}/hide`, decision).expect(
          200,
        ),
      );
      await post(op, `/me/decisions/${hide.id}/appeal`, {
        text: 'Cette photo respecte les règles.',
      }).expect(201);
      const resolve = (a: Account) =>
        post(a, `/moderation/appeals/${hide.id}/resolve`, {
          outcome: 'UPHELD',
          statement: STATEMENT,
        });
      expect(bodyOf<ErrorBody>(await resolve(op)).code).toBe(
        'COMMUNITY_OWN_CASE',
      );
      expect(bodyOf<ErrorBody>(await resolve(other)).code).toBe(
        'COMMUNITY_APPEAL_SAME_OPERATOR',
      );
      const appeals = async (a: Account) =>
        (
          await get<Queue<{ id: string; blockedBy: string | null }>>(
            a,
            '/moderation/appeals',
          )
        ).items.find((x) => x.id === hide.id);
      expect((await appeals(op))?.blockedBy).toBe('OWN_CASE');
      expect((await appeals(other))?.blockedBy).toBe('SAME_OPERATOR');
      await resolve(await operator('opown3')).expect(200);
    });

    it('seul opérateur vérifié : il peut réexaminer sa propre décision', async () => {
      const [ann, op] = [await member('ann'), await operator('opsolo')];
      const p = await photo(ann, 'Photo contestée');
      const hide = bodyOf<IdBody>(
        await post(op, `/moderation/posts/${p.id}/hide`, {
          reason: 'OTHER',
          statement: STATEMENT,
        }).expect(200),
      );
      await post(ann, `/me/decisions/${hide.id}/appeal`, {
        text: 'Regardez de nouveau, merci.',
      }).expect(201);
      // Les autres opérateurs de la base de test perdent leur vérification le temps de l'appel.
      const others = await prisma.user.findMany({
        where: {
          role: 'OPERATOR',
          emailVerifiedAt: { not: null },
          id: { not: op.userId },
        },
        select: { id: true, emailVerifiedAt: true },
      });
      const ids = others.map((o) => o.id);
      await prisma.user.updateMany({
        where: { id: { in: ids } },
        data: { emailVerifiedAt: null },
      });
      try {
        await post(op, `/moderation/appeals/${hide.id}/resolve`, {
          outcome: 'REVERSED',
          statement: STATEMENT,
        }).expect(200);
      } finally {
        await prisma.user.updateMany({
          where: { id: { in: ids } },
          data: { emailVerifiedAt: new Date() },
        });
      }
    });

    it('un exposé des motifs vide à l’affichage est refusé (400)', async () => {
      const [ann, op] = [await member('ann'), await operator('opvide')];
      const p = await question(ann, 'Une question');
      const res = await post(op, `/moderation/posts/${p.id}/hide`, {
        reason: 'OTHER',
        statement: ' '.repeat(12),
      });
      expect(res.status).toBe(400);
      expect(bodyOf<ErrorBody>(res).code).toBe('COMMUNITY_STATEMENT_REQUIRED');
    });

    it('un opérateur lit un contenu masqué dans son contexte ; un membre, non', async () => {
      const [ann, ben, op] = [
        await member('ann'),
        await member('ben'),
        await operator('opread'),
      ];
      const q = await question(ann, 'Contexte complet');
      const c = await reply(ben, q.id, 'Une réponse masquée');
      for (const target of [`comments/${c}`, `posts/${q.id}`]) {
        await post(op, `/moderation/${target}/hide`, {
          reason: 'OTHER',
          statement: STATEMENT,
        }).expect(200);
      }
      await get(ben, `/posts/${q.id}`, 404);
      const view = await get<PostBody>(op, `/posts/${q.id}`);
      expect(view.operatorView).toBe(true);
      expect(view.comments.items.map((x) => x.id)).toEqual([c]);
    });

    it('l’auteur d’une publication masquée reçoit la décision à lire, et lui seul', async () => {
      const [ann, op] = [await member('ann'), await operator('opdecide')];
      const q = await question(ann, 'Question à masquer');
      type Read = PostBody & { decisionId: string | null };
      expect((await get<Read>(ann, `/posts/${q.id}`)).decisionId).toBeNull();
      const hide = bodyOf<IdBody>(
        await post(op, `/moderation/posts/${q.id}/hide`, {
          reason: 'OTHER',
          statement: STATEMENT,
        }).expect(200),
      );
      expect((await get<Read>(ann, `/posts/${q.id}`)).decisionId).toBe(hide.id);
      expect((await get<Read>(op, `/posts/${q.id}`)).decisionId).toBeNull();
    });

    it('un contenu masqué ne se classe pas sans suite : il se rétablit ou reste masqué', async () => {
      const [ann, op] = [await member('ann'), await operator('opkeep')];
      const reporters = [
        await member('ben'),
        await member('cleo'),
        await member('dan'),
      ];
      const q = await question(ann, 'Question signalée trois fois');
      for (const r of reporters) {
        await post(r, `/posts/${q.id}/report`, { reason: 'SPAM' }).expect(200);
      }
      const status = async () =>
        (await prisma.communityPost.findUnique({ where: { id: q.id } }))!
          .status;
      expect(await status()).toBe('HIDDEN_AUTO');

      const dismissed = await post(op, `/moderation/posts/${q.id}/dismiss`, {
        statement: STATEMENT,
      });
      expect(dismissed.status).toBe(409);
      expect(bodyOf<ErrorBody>(dismissed).code).toBe(
        'COMMUNITY_CONTENT_HIDDEN',
      );
      const open = () =>
        prisma.communityReport.count({
          where: { postId: q.id, status: 'OPEN' },
        });
      expect(await open()).toBe(3);

      await post(op, `/moderation/posts/${q.id}/hide`, {
        reason: 'SPAM',
        statement: STATEMENT,
      }).expect(200);
      expect(await status()).toBe('HIDDEN_MODERATOR');
      expect(await open()).toBe(0);
    });

    it('un recours accueilli lève la suspension contestée, pas celle prononcée depuis', async () => {
      const [ann, op] = [await member('ann'), await operator('optwice')];
      const suspend = async (days: number) =>
        bodyOf<IdBody>(
          await post(op, `/moderation/users/${ann.handle}/suspend`, {
            reason: 'SPAM',
            statement: STATEMENT,
            days,
          }).expect(200),
        );
      const first = await suspend(5);
      await post(ann, `/me/decisions/${first.id}/appeal`, {
        text: 'Cette première suspension est injustifiée.',
      }).expect(201);
      const second = await suspend(30);
      const other = await operator('optwice2');
      await post(other, `/moderation/appeals/${first.id}/resolve`, {
        outcome: 'REVERSED',
        statement: STATEMENT,
      }).expect(200);
      const until = (await prisma.user.findUnique({
        where: { id: ann.userId },
      }))!.communitySuspendedUntil;
      const kept = await prisma.communityModerationAction.findUnique({
        where: { id: second.id },
      });
      expect(until).toEqual(kept!.suspendedUntil);
    });

    it('lever une suspension par sa décision, même après le départ du membre', async () => {
      const [ann, op] = [await member('ann'), await operator('oplift')];
      const suspend = bodyOf<IdBody>(
        await post(op, `/moderation/users/${ann.handle}/suspend`, {
          reason: 'SPAM',
          statement: STATEMENT,
          days: 5,
        }).expect(200),
      );
      await http().delete('/community/profile').set(bearer(ann)).expect(204);
      const log = await get<Page<{ id: string; canLift: boolean }>>(
        op,
        '/moderation/log?limit=50',
      );
      expect(log.items.find((a) => a.id === suspend.id)?.canLift).toBe(true);
      const lift = () =>
        post(op, `/moderation/decisions/${suspend.id}/unsuspend`, {
          statement: STATEMENT,
        });
      await lift().expect(200);
      expect(
        (await prisma.user.findUnique({ where: { id: ann.userId } }))!
          .communitySuspendedUntil,
      ).toBeNull();
      await lift().expect(404);
    });

    it('files paginées et compteurs', async () => {
      const [ann, op] = [await member('ann'), await operator('oppage')];
      const before = await get<Counts>(op, '/moderation/counts');
      for (let i = 0; i < 3; i++) {
        const p = await question(ann, `À masquer ${i}`);
        await post(op, `/moderation/posts/${p.id}/hide`, {
          reason: 'OTHER',
          statement: STATEMENT,
        }).expect(200);
      }
      const after = await get<Counts>(op, '/moderation/counts');
      expect(after.hidden).toBe(before.hidden + 3);
      const first = await get<Queue<{ targetId: string }>>(
        op,
        '/moderation/hidden?limit=2',
      );
      expect(first.items).toHaveLength(2);
      expect(first.nextOffset).toBe(2);
      const second = await get<Queue<{ targetId: string }>>(
        op,
        '/moderation/hidden?limit=2&offset=2',
      );
      const ids = [...first.items, ...second.items].map((i) => i.targetId);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });

  // ---------------------------------------------------------------------------
  describe('alertes aux opérateurs', () => {
    const settled = () => app.get(CommunityAlertsService).settled();
    const alerts = (op: Account) => mailsTo(op.email, /la modération vous/);

    /** File vide : les signalements et recours laissés par les autres tests sont clos. */
    async function emptyQueues() {
      const closed = { status: 'DISMISSED' as const, resolvedAt: new Date() };
      await prisma.communityReport.updateMany({
        where: { status: 'OPEN' },
        data: closed,
      });
      await prisma.communityUserReport.updateMany({
        where: { status: 'OPEN' },
        data: closed,
      });
      await prisma.communityModerationAction.updateMany({
        where: { appealStatus: 'PENDING' },
        data: { appealStatus: 'UPHELD', appealResolvedAt: new Date() },
      });
      await prisma.communityModerationAction.deleteMany({
        where: { action: 'AUTO_HIDE' },
      });
    }

    it('un e-mail quand la file se remplit, pas à chaque signalement, sans rien du contenu', async () => {
      const [ann, ben, cleo, op] = [
        await member('ann'),
        await member('ben'),
        await member('cleo'),
        await operator('opalert'),
      ];
      const p = await photo(ann, 'Texte signalé');
      await settled();
      await emptyQueues();
      send.mockClear();
      await post(ben, `/posts/${p.id}/report`, { reason: 'SPAM' }).expect(200);
      await settled();
      expect(alerts(op)).toHaveLength(1);
      const [{ text }] = alerts(op);
      expect(text).toContain(
        'https://app.captivia.example/fr/communaute/moderation',
      );
      expect(text).not.toContain('Texte signalé');
      expect(text).not.toContain(ann.handle);
      await post(cleo, `/posts/${p.id}/report`, { reason: 'SPAM' }).expect(200);
      await settled();
      expect(alerts(op)).toHaveLength(1);

      // Troisième signalement : masquage automatique, une alerte et une seule.
      const dan = await member('dan');
      await post(dan, `/posts/${p.id}/report`, { reason: 'SPAM' }).expect(200);
      await settled();
      expect(alerts(op)).toHaveLength(2);
      expect(alerts(op)[1].text).toContain('masqué automatiquement');

      // Recours\u00a0: l'opérateur est prévenu aussi.
      const decisions = await get<Page<IdBody>>(ann, '/me/decisions');
      await post(ann, `/me/decisions/${decisions.items[0].id}/appeal`, {
        text: 'Ma photo respecte les règles.',
      }).expect(201);
      await settled();
      expect(alerts(op)).toHaveLength(3);
      expect(alerts(op)[2].text).toContain('conteste une décision');
      expect(alerts(op)[2].text).toContain(
        '/communaute/moderation?onglet=recours',
      );
    });

    it('rappel quotidien seulement si quelque chose attend depuis longtemps', async () => {
      const [ann, ben, op] = [
        await member('ann'),
        await member('ben'),
        await operator('opremind'),
      ];
      await emptyQueues();
      const remind = () => app.get(CommunityAlertsService).remind();
      expect(await remind()).toBe(0);
      await post(ben, `/users/${ann.handle}/report`, {
        reason: 'HARASSMENT',
      }).expect(200);
      await settled();
      expect(await remind()).toBe(0);
      await prisma.communityUserReport.updateMany({
        where: { reporterId: ben.userId },
        data: { createdAt: new Date(Date.now() - DAY_MS) },
      });
      send.mockClear();
      expect(await remind()).toBeGreaterThanOrEqual(1);
      expect(alerts(op)[0].text).toContain('Membres signalés\u00a0: 1');
      expect(alerts(op)[0].text).toContain(
        '/communaute/moderation?onglet=membres',
      );
      process.env.COMMUNITY_ENABLED = 'false';
      try {
        expect(await remind()).toBe(0);
      } finally {
        process.env.COMMUNITY_ENABLED = 'true';
      }
    });
  });

  // ---------------------------------------------------------------------------
  it('contenu supprimé par son auteur : le signalement quitte la file, reste dans l’historique', async () => {
    const [ann, ben, op] = [
      await member('ann'),
      await member('ben'),
      await operator('oporph'),
    ];
    const p = await photo(ann, 'Bientôt supprimée');
    await post(ben, `/posts/${p.id}/report`, { reason: 'SPAM' }).expect(200);
    const before = await get<Counts>(op, '/moderation/counts');
    await http()
      .delete(`/community/posts/${p.id}`)
      .set(bearer(ann))
      .expect(204);
    const after = await get<Counts>(op, '/moderation/counts');
    expect(after.reports).toBe(before.reports - 1);
    const mine = await get<Page<Record<string, unknown>>>(ben, '/me/reports');
    expect(mine.items[0]).toMatchObject({
      targetType: 'POST',
      targetId: null,
      targetExists: false,
      status: 'DISMISSED',
      decision: null,
    });
  });
});
