import type { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { GUEST_CREATION_LIMIT } from '../src/common/guards/rate-limit.guard';
import { createTestApp } from './utils/create-app';
import { bodyOf, AuthBody } from './utils/http';

/**
 * Limites de débit derrière Cloudflare + Render : deux visiteurs arrivent par le même nœud (même
 * adresse socket) et ne doivent pas partager leur compteur.
 */
describe('IP du visiteur et limites de débit (e2e)', () => {
  let app: INestApplication;
  let url: string;
  const guestIds: string[] = [];
  const previous = process.env.CLIENT_IP_HEADER;

  const guestFrom = async (
    ip: string,
    headers: Record<string, string> = {},
  ) => {
    const res = await request(url)
      .post('/auth/guest')
      .set('CF-Connecting-IP', ip)
      .set(headers)
      .send({});
    if (res.status === 201) guestIds.push(bodyOf<AuthBody>(res).user.id);
    return res.status;
  };

  beforeEach(async () => {
    process.env.CLIENT_IP_HEADER = 'cf-connecting-ip';
    ({ app, url } = await createTestApp());
  });
  afterEach(async () => {
    await app
      .get(PrismaService)
      .user.deleteMany({ where: { id: { in: guestIds.splice(0) } } });
    await app.close();
  });
  afterAll(() => {
    if (previous === undefined) delete process.env.CLIENT_IP_HEADER;
    else process.env.CLIENT_IP_HEADER = previous;
  });

  it('un visiteur qui épuise sa limite ne bloque pas le suivant ; X-Forwarded-For forgé sans effet', async () => {
    for (let i = 0; i < GUEST_CREATION_LIMIT; i++) {
      expect(await guestFrom('203.0.113.7')).toBe(201);
    }
    expect(await guestFrom('203.0.113.7')).toBe(429);
    expect(
      await guestFrom('203.0.113.7', {
        'X-Forwarded-For': '198.51.100.200',
        'True-Client-IP': '198.51.100.201',
      }),
    ).toBe(429);
    expect(await guestFrom('203.0.113.8')).toBe(201);
  });

  it('sans CLIENT_IP_HEADER, changer CF-Connecting-IP ne donne pas de nouveau compteur', async () => {
    delete process.env.CLIENT_IP_HEADER;
    for (let i = 0; i < GUEST_CREATION_LIMIT; i++) {
      expect(await guestFrom(`203.0.113.${i + 1}`)).toBe(201);
    }
    expect(await guestFrom('203.0.113.250')).toBe(429);
  });

  it('le filet global compte aussi par visiteur', async () => {
    const remaining = async (ip: string) => {
      const res = await request(url)
        .get('/affiliate-stores')
        .set('CF-Connecting-IP', ip);
      return Number(res.headers['x-ratelimit-remaining']);
    };
    const first = await remaining('203.0.113.20');
    expect(await remaining('203.0.113.20')).toBe(first - 1);
    expect(await remaining('203.0.113.21')).toBe(first);
  });

  it('U+0000 dans un corps, une requête ou un chemin : 400 et jamais 500', async () => {
    const register = await request(url).post('/auth/register').send({
      email: 'nul-char@captivia.local',
      password: 'Motdepasse\u0000long',
      acceptTerms: true,
      ageConfirmed: true,
    });
    expect(register.status).toBe(400);
    expect(bodyOf<{ code: string }>(register).code).toBe('INVALID_CHARACTER');
    await request(url).get('/species/search?q=chat%00').expect(400);
    await request(url).get('/public/animals/abc%00def').expect(400);
  });
});
