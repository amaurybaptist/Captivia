import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';
import * as request from 'supertest';
import sharpModule = require('sharp');
import { AppModule } from '../../src/app.module';
import { CacheModule } from '../../src/cache/cache.module';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import {
  AuthRateLimitGuard,
  GuestCreationRateLimitGuard,
  RateLimitGuard,
} from '../../src/common/guards/rate-limit.guard';
import { CommunityActivityService } from '../../src/community/community-activity.service';
import type { ActivityView } from '../../src/community/community-activity.service';
import { CommunityAlertsService } from '../../src/community/community-alerts.service';
import { COMMUNITY_RULES_VERSION } from '../../src/community/community.constants';
import type { PostView } from '../../src/community/community.presenter';
import { MailService } from '../../src/mail/mail.service';
import { PushDispatcher } from '../../src/notifications/push-dispatcher';
import type { PushReminderPayload } from '../../src/notifications/push-sender';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TestCacheModule } from '../test-cache.module';
import { AuthBody, bodyOf, ErrorBody, IdBody, Page } from './http';

const sharp = sharpModule as unknown as typeof sharpModule.default;
const DAY_MS = 24 * 60 * 60 * 1000;
export const PASSWORD = 'Social1234!xx';

export interface Member {
  email: string;
  token: string;
  userId: string;
  handle: string;
}

export interface SentMail {
  to: string;
  subject: string;
  text: string;
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Application complète, communauté ouverte, envois simulés : base des tests du réseau social. */
export class CommunityWorld {
  private readonly emails: string[] = [];
  private readonly tag = `${Date.now() % 1_000_000}${Math.floor(Math.random() * 1000)}`;
  private readonly prevEnv = { ...process.env };
  private url = '';
  private n = 0;
  private mediaDir = '';
  app: INestApplication;
  prisma: PrismaService;
  mail: jest.SpyInstance;
  push: jest.SpyInstance;

  constructor(private readonly name: string) {}

  async start(): Promise<void> {
    this.mediaDir = mkdtempSync(path.join(tmpdir(), `captivia-${this.name}-`));
    Object.assign(process.env, {
      MEDIA_LOCAL_DIR: this.mediaDir,
      MEDIA_DRIVER: 'local',
      COMMUNITY_ENABLED: 'true',
      COMMUNITY_HIDE_THRESHOLD: '3',
      COMMUNITY_POSTS_PER_HOUR: '1000',
      COMMUNITY_COMMENTS_PER_MINUTE: '1000',
      COMMUNITY_UPLOADS_PER_HOUR: '1000',
      COMMUNITY_MESSAGES_PER_MINUTE: '1000',
      COMMUNITY_MESSAGE_REQUESTS_PER_DAY: '1000',
      FRONTEND_URL: 'https://app.captivia.example',
    });
    delete process.env.MEDIA_PUBLIC_BASE_URL;
    delete process.env.COMMUNITY_REPORT_MIN_ACCOUNT_AGE_DAYS;
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideModule(CacheModule)
      .useModule(TestCacheModule)
      .overrideGuard(AuthRateLimitGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(GuestCreationRateLimitGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RateLimitGuard)
      .useValue({ canActivate: () => true })
      .compile();
    this.app = fixture.createNestApplication();
    this.app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    this.app.useGlobalFilters(new HttpExceptionFilter());
    await this.app.listen(0, '127.0.0.1');
    this.url = await this.app.getUrl();
    this.prisma = this.app.get(PrismaService);
    this.mail = jest
      .spyOn(this.app.get(MailService), 'send')
      .mockResolvedValue({ sent: true, simulated: true, attempts: 1 });
    this.push = jest
      .spyOn(this.app.get(PushDispatcher), 'deliver')
      .mockResolvedValue({ sent: 1, failed: 0, removed: 0 });
  }

  async stop(): Promise<void> {
    process.env = { ...this.prevEnv };
    await this.prisma?.user.deleteMany({
      where: { email: { in: this.emails } },
    });
    await this.app?.close();
    rmSync(this.mediaDir, { recursive: true, force: true });
  }

  http() {
    return request(this.url);
  }

  /** Compte vérifié avec profil actif ; `profile: false` : sans profil de communauté. */
  async member(
    name: string,
    opts: { ageDays?: number; locale?: string; profile?: boolean } = {},
  ): Promise<Member> {
    const email = `${this.name}-${name}-${this.tag}-${this.n++}@captivia.local`;
    const res = await this.http()
      .post('/auth/register')
      .send({
        email,
        password: PASSWORD,
        locale: opts.locale ?? 'fr',
        acceptTerms: true,
        ageConfirmed: true,
      })
      .expect(201);
    this.emails.push(email);
    const account = {
      email,
      token: bodyOf<AuthBody>(res).accessToken,
      userId: bodyOf<AuthBody>(res).user.id,
      handle: `${name}${this.tag}${this.n++}`.slice(0, 30),
    };
    await this.prisma.user.update({
      where: { id: account.userId },
      data: {
        emailVerifiedAt: new Date(),
        createdAt: new Date(Date.now() - (opts.ageDays ?? 30) * DAY_MS),
      },
    });
    if (opts.profile !== false) await this.join(account);
    return account;
  }

  async join(a: Member): Promise<void> {
    await this.call('post', a, '/profile', 201, {
      handle: a.handle,
      acceptRules: true,
      rulesVersion: COMMUNITY_RULES_VERSION,
    });
  }

  async operator(name: string): Promise<Member> {
    const op = await this.member(name);
    await this.prisma.user.update({
      where: { id: op.userId },
      data: { role: 'OPERATOR' },
    });
    return op;
  }

  /** Appel d'une route `/community…`, statut vérifié. */
  async call<T = Record<string, unknown>>(
    method: Method,
    a: Member,
    route: string,
    status = 200,
    body?: object,
  ): Promise<T> {
    const req = this.http()
      [method](`/community${route}`)
      .set('Authorization', `Bearer ${a.token}`);
    const res = await (body ? req.send(body) : req);
    if (res.status !== status) {
      throw new Error(
        `${method.toUpperCase()} ${route} : ${res.status} au lieu de ${status} ${JSON.stringify(res.body)}`,
      );
    }
    return bodyOf<T>(res);
  }

  /** Code d'erreur d'un appel refusé. */
  async refused(
    method: Method,
    a: Member,
    route: string,
    status: number,
    body?: object,
  ): Promise<string | undefined> {
    return (await this.call<ErrorBody>(method, a, route, status, body)).code;
  }

  question(a: Member, body: string, extra: object = {}): Promise<PostView> {
    return this.call('post', a, '/posts', 201, {
      type: 'QUESTION',
      body,
      ...extra,
    });
  }

  async photo(a: Member, body: string, extra: object = {}): Promise<PostView> {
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
    const media = bodyOf<IdBody>(
      await this.http()
        .post('/community/media')
        .set('Authorization', `Bearer ${a.token}`)
        .attach('file', image, { filename: 'a.jpg', contentType: 'image/jpeg' })
        .expect(201),
    );
    return this.call('post', a, '/posts', 201, {
      type: 'PHOTO',
      body,
      mediaIds: [media.id],
      ...extra,
    });
  }

  async reply(
    a: Member,
    postId: string,
    body: string,
    parentId?: string,
  ): Promise<string> {
    const { id } = await this.call<IdBody>(
      'post',
      a,
      `/posts/${postId}/comments`,
      201,
      { body, ...(parentId ? { parentId } : {}) },
    );
    return id;
  }

  /** Animal du carnet, créé en base : ce n'est pas lui qui est testé ici. */
  async animal(a: Member, name: string, speciesId: number): Promise<string> {
    const { id } = await this.prisma.animal.create({
      data: { userId: a.userId, name, speciesId },
      select: { id: true },
    });
    return id;
  }

  async activity(a: Member): Promise<ActivityView[]> {
    return (
      await this.call<Page<ActivityView>>(
        'get',
        a,
        '/me/notifications?limit=50',
      )
    ).items;
  }

  /**
   * Active les notifications du membre à toute heure. Sans heures calmes choisies, rien ne sonne de
   * 22 h à 8 h : le test échouerait la nuit. « 00:01 → 00:00 » passe minuit et couvre les 24 h.
   */
  async enablePush(a: Member): Promise<void> {
    await this.call('patch', a, '/profile', 200, { notifyPush: true });
    const schedule = { start: '00:01', end: '00:00' };
    await this.prisma.notificationPreference.upsert({
      where: { userId: a.userId },
      create: { userId: a.userId, types: {}, schedule },
      update: { schedule },
    });
  }

  /** Notifications push parties vers ce compte, une fois les envois en cours terminés. */
  async pushesTo(a: Member): Promise<PushReminderPayload[]> {
    await this.app.get(CommunityActivityService).settled();
    return (this.push.mock.calls as [string, PushReminderPayload][])
      .filter(([userId]) => userId === a.userId)
      .map(([, payload]) => payload);
  }

  async mailsTo(a: Member): Promise<SentMail[]> {
    await this.app.get(CommunityAlertsService).settled();
    return (this.mail.mock.calls as [SentMail][])
      .map(([mail]) => mail)
      .filter((mail) => mail.to === a.email);
  }
}
