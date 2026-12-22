import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { PUBLIC_CATALOG_CACHE } from '../src/common/http/public-cache.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/create-app';
import { bodyOf } from './utils/http';

const PASSWORD = 'MotDePasse-e2e-2026';

/**
 * Relais anonymes vers des fournisseurs, que ni le site ni l'app n'appelaient : n'importe qui
 * pouvait s'en servir pour épuiser nos quotas. Ils restent fermés.
 */
describe('Surface publique de l’API', () => {
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    ({ app, url } = await createTestApp());
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it.each([
    '/gateway/enriched?query=boa',
    '/gateway/search?query=boa',
    '/gateway/health',
    '/api/open-data/multi?query=boa',
    '/api/open-data/eol/taxon?taxonId=1',
    '/wikidata/entity?qid=Q140',
    '/wikipedia/search?query=boa',
    '/pubmed/search?q=boa',
    '/speciesplus/search?name=Boa+constrictor',
    '/speciesplus/taxon/1/cites',
    '/food/search?q=dog',
    '/food/product/3017620422003',
    '/food/categories',
    '/equipment/categories',
    '/species/search/advanced?query=chat',
    '/species/search/suggestions?query=chat',
    '/species/2448340/vernacular',
    '/species/2448340/iucn',
    '/species/2448340/distributions',
    '/species/2448340/metrics',
    '/species/2448340/occurrences/count',
    '/amazon/search?q=terrarium',
    '/analytics',
    '/monitoring/metrics',
    '/errors/recent',
  ])('GET %s → 404', async (path) => {
    await request(url).get(path).expect(404);
  });

  it.each([
    ['post', '/gateway/clear-cache/5212'],
    ['post', '/analytics/track?endpoint=/species&duration=12'],
  ] as const)('%s %s → 404', async (method, path) => {
    await request(url)[method](path).expect(404);
  });

  describe('cache des lectures du catalogue', () => {
    it.each([
      '/species/5221172',
      '/species/5221172/media',
      '/species/5221172/health?locale=fr',
      '/species/5221172/legislation',
      '/equipment?speciesId=5221172',
      '/food/species/dog',
    ])('GET %s : conservable une heure', async (path) => {
      const res = await request(url).get(path).expect(200);
      expect(res.headers['cache-control']).toBe(PUBLIC_CATALOG_CACHE);
    });

    it('une erreur n’est jamais conservée', async () => {
      const missing = await request(url).get('/species/999999').expect(404);
      expect(missing.headers['cache-control']).toBeUndefined();
      const invalid = await request(url).get('/species/abc').expect(400);
      expect(invalid.headers['cache-control']).toBeUndefined();
    });

    it('une route de compte ne porte jamais de cache public', async () => {
      const res = await request(url).get('/users/me/animals').expect(401);
      expect(res.headers['cache-control']).toBeUndefined();
    });
  });

  describe('GET /health/diagnostics', () => {
    const email = `diagnostics-${Date.now()}@captivia.local`;
    let token: string;
    let userId: string;

    beforeAll(async () => {
      const res = await request(url)
        .post('/auth/register')
        .send({
          email,
          password: PASSWORD,
          locale: 'fr',
          acceptTerms: true,
          ageConfirmed: true,
        })
        .expect(201);
      const body = bodyOf<{ accessToken: string; user: { id: string } }>(res);
      token = body.accessToken;
      userId = body.user.id;
    });

    afterAll(async () => {
      await app.get(PrismaService).user.deleteMany({ where: { id: userId } });
    });

    const read = () =>
      request(url)
        .get('/health/diagnostics')
        .set('Authorization', `Bearer ${token}`);

    it('refuse un anonyme et un compte ordinaire', async () => {
      await request(url).get('/health/diagnostics').expect(401);
      await read().expect(403);
    });

    it('dit à un opérateur ce qui est éteint et l’état des fournisseurs, sans aucun secret', async () => {
      await app.get(PrismaService).user.update({
        where: { id: userId },
        data: { role: 'OPERATOR', emailVerifiedAt: new Date() },
      });
      const res = await read().expect(200);
      const body = bodyOf<{
        features: { id: string; enabled: boolean }[];
        providers: Record<string, string>;
      }>(res);
      expect(body.features.map((feature) => feature.id)).toEqual(
        expect.arrayContaining(['mail', 'web-push', 'error-tracking']),
      );
      expect(body.providers).toMatchObject({ openpetfoodfacts: 'closed' });
      expect(JSON.stringify(body)).not.toContain(process.env.JWT_SECRET);
    });
  });
});
