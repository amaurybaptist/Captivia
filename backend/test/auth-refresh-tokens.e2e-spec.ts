import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { httpServer } from './utils/http';
import { App } from 'supertest/types';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { CacheModule } from '../src/cache/cache.module';
import { TestCacheModule } from './test-cache.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthRateLimitGuard } from '../src/common/guards/rate-limit.guard';
import { MailService } from '../src/mail/mail.service';

jest.setTimeout(60000);

interface AuthBody {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string; emailVerified: boolean };
}
const body = (res: { body: unknown }): AuthBody => res.body as AuthBody;
const sha256 = (v: string) =>
  crypto.createHash('sha256').update(v).digest('hex');

/**
 * W1-01 — refresh tokens rotatifs : rotation, réutilisation détectée (révocation de la
 * famille), rotations concurrentes, logout, logout-all, change-password.
 */
describe('Auth E2E — refresh tokens (W1-01)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: MailService;
  const PASSWORD = 'RefreshTok123!';
  const tag = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const emailFor = (name: string) => `rt-${name}-${tag}@captivia.local`;
  const server = (): App => httpServer(app);

  function register(email: string) {
    return request(server())
      .post('/auth/register')
      .set('User-Agent', 'jest-e2e')
      .send({
        email,
        password: PASSWORD,
        acceptTerms: true,
        ageConfirmed: true,
      });
  }
  const refresh = (refreshToken: string) =>
    request(server()).post('/auth/refresh').send({ refreshToken });
  const me = (accessToken: string) =>
    request(server())
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideModule(CacheModule)
      .useModule(TestCacheModule)
      .overrideGuard(AuthRateLimitGuard)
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
    await app.init();
    prisma = app.get(PrismaService);
    mail = app.get(MailService);
    jest
      .spyOn(mail, 'sendEmailVerification')
      // E-mail de vérification envoyé à l'inscription : neutralisé ici.
      .mockResolvedValue({ sent: true, simulated: true, attempts: 1 });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.user.deleteMany({
        where: { email: { endsWith: `-${tag}@captivia.local` } },
      });
    }
    if (app) await app.close();
  });

  describe('W1-01 — refresh tokens', () => {
    it('login/register renvoient {accessToken, refreshToken} ; seul le hash est stocké', async () => {
      const email = emailFor('pair');
      const reg = await register(email).expect(201);
      expect(body(reg).accessToken).toEqual(expect.any(String));
      expect(body(reg).refreshToken).toMatch(/^[a-f0-9]{64}$/);
      expect(body(reg).user.emailVerified).toBe(false);

      const login = await request(server())
        .post('/auth/login')
        .send({ email, password: PASSWORD })
        .expect(200);
      expect(body(login).refreshToken).toMatch(/^[a-f0-9]{64}$/);

      const rows = await prisma.refreshToken.findMany({
        where: { user: { email } },
      });
      expect(rows).toHaveLength(2);
      // Deux sessions = deux familles distinctes
      expect(new Set(rows.map((r) => r.familyId)).s…13439 tokens truncated…: 'Search query' })
  @ApiQuery({ name: 'limit', required: false, default: 20 })
  @ApiQuery({ name: 'offset', required: false, default: 0 })
  @ApiQuery({ name: 'kingdom', required: false })
  @ApiQuery({ name: 'phylum', required: false })
  @ApiQuery({ name: 'class', required: false })
  @ApiQuery({ name: 'order', required: false })
  @ApiQuery({ name: 'family', required: false })
  @ApiQuery({ name: 'genus', required: false })
  @ApiQuery({ name: 'rank', required: false })
  @ApiQuery({ name: 'iucnStatus', required: false })
  @ApiQuery({ name: 'country', required: false })
  @ApiResponse({ status: 200, description: 'Species found' })
  @ApiResponse({ status: 404, description: 'Invalid query' })
  async search(@Query() searchDto: SearchSpeciesDto) {
    // La recherche peut se faire par texte OU par filtre(s) seul(s) (ex. catégorie
    // depuis la page d'accueil). 400 uniquement si aucun critère n'est fourni.
    const hasQuery = !!searchDto.q?.trim();
    const hasFilters = !!(
      searchDto.kingdom ||
      searchDto.phylum ||
      searchDto.class ||
      searchDto.order ||
      searchDto.family ||
      searchDto.genus ||
      searchDto.rank ||
      searchDto.iucnStatus ||
      searchDto.country
    );
    if (!hasQuery && !hasFilters) {
      throw new BadRequestException('Query parameter is required');
    }

    const filters = {
      kingdom: searchDto.kingdom,
      phylum: searchDto.phylum,
      class: searchDto.class,
      order: searchDto.order,
      family: searchDto.family,
      genus: searchDto.genus,
      rank: searchDto.rank,
      iucnStatus: searchDto.iucnStatus,
      country: searchDto.country,
      limit: searchDto.limit,
      offset: searchDto.offset,
    };

    const results = await this.speciesService.searchSpecies(
      searchDto.q || '',
      searchDto.limit || 20,
      searchDto.offset || 0,
      Object.fromEntries(
        Object.entries(filters).filter(
          ([, v]) => v !== undefined && v !== null && v !== '',
        ),
      ),
    );
    return results;
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get species details by ID' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Species details' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getSpecies(@Param() getSpeciesDto: GetSpeciesDto) {
    const id = getSpeciesDto.id;
    if (!/^\d+$/.test(id)) {
      throw new NotFoundException('Species not found');
    }
    try {
      const response = await this.speciesService.getSpecies(id);
      return response;
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch species details');
    }
  }

  @Get(':id/vernacular')
  @ApiOperation({ summary: 'Get vernacular names for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Vernacular names' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getVernacularNames(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      const response = await this.speciesService.getVernacularNames(
        getSpeciesDto.id,
      );
      return response.results || [];
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch vernacular names');
    }
  }

  @Get(':id/iucn')
  @ApiOperation({ summary: 'Get IUCN status for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'IUCN status' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getIucn(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      return await this.speciesService.getIucn(getSpeciesDto.id);
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException(
          'IUCN status not available for this species',
        );
      }
      throw toUpstreamHttpException(error, 'Failed to fetch IUCN status');
    }
  }

  @Get(':id/reproduction')
  @ApiOperation({ summary: 'Get reproduction factsheet for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Reproduction factsheet' })
  @ApiResponse({
    status: 404,
    description: 'Reproduction data not available for this species',
  })
  async getReproduction(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      return await this.speciesService.getReproduction(getSpeciesDto.id);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new NotFoundException(
          'Reproduction data not available for this species',
        );
      }
      throw new InternalServerErrorException(
        'Failed to fetch reproduction data',
      );
    }
  }

  @Get(':id/distributions')
  @ApiOperation({ summary: 'Get distribution data for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Distribution data' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getDistributions(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      const response = await this.speciesService.getDistributions(
        getSpeciesDto.id,
      );
      return response;
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch distribution data');
    }
  }

  @Get(':id/media')
  @ApiOperation({ summary: 'Get media for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Media data' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getMedia(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      const response = await this.speciesService.getMedia(getSpeciesDto.id);
      return response.results || [];
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch media data');
    }
  }

  @Get(':id/metrics')
  @ApiOperation({ summary: 'Get metrics for a species' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Metrics data' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async getMetrics(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      return await this.speciesService.getMetrics(getSpeciesDto.id);
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch metrics');
    }
  }

  @Get(':id/occurrences/count')
  @ApiOperation({ summary: 'Get occurrence count by country' })
  @ApiParam({ name: 'id', description: 'Species ID' })
  @ApiResponse({ status: 200, description: 'Occurrence count' })
  @ApiResponse({ status: 404, description: 'Species not found' })
  async countOccurrences(@Param() getSpeciesDto: GetSpeciesDto) {
    try {
      return await this.speciesService.countOccurrences(getSpeciesDto.id);
    } catch (error) {
      // Check if error is a 404 (not found) - either from axios or NotFoundException
      if (isUpstreamNotFound(error) || error instanceof NotFoundException) {
        throw new NotFoundException('Species not found');
      }
      throw toUpstreamHttpException(error, 'Failed to fetch occurrence count');
    }
  }
}
