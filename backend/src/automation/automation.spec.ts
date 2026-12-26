import { INestApplication, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import type { App } from 'supertest/types';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { CareChanges } from '../notifications/care-changes';
import { NotificationsSchedulerService } from '../notifications/notifications-scheduler.service';
import {
  isAutomationAuthorized,
  readAutomationConfig,
} from './automation.config';
import { AutomationController } from './automation.controller';
import { AutomationService } from './automation.service';

const tickSecret = 'a'.repeat(48);
const registrationSecret = 'b'.repeat(48);
const configured = {
  AUTOMATION_ENABLED: 'true',
  AUTOMATION_SECRET: tickSecret,
  SCHEDULER_SECRET: registrationSecret,
  SCHEDULER_URL: 'https://scheduler.example.workers.dev/schedule',
};

describe('configuration du réveil externe', () => {
  it('reste éteinte par défaut et refuse une configuration incomplète', () => {
    expect(readAutomationConfig({})).toBeNull();
    expect(readAutomationConfig({ AUTOMATION_ENABLED: 'true' })).toBeNull();
    expect(
      readAutomationConfig({ ...configured, SCHEDULER_SECRET: tickSecret }),
    ).toBeNull();
    expect(
      readAutomationConfig({ ...configured, AUTOMATION_SECRET: 'court' }),
    ).toBeNull();
    expect(readAutomationConfig(configured)?.registrationUrl.pathname).toBe(
      '/schedule',
    );
  });

  it.each([
    'http://worker.example/schedule',
    'https://worker.example/schedule?token=x',
    'https://worker.example/',
    'https://user:pass@worker.example/schedule',
    'https://worker.example:1234/schedule',
  ])('refuse une URL non conforme (%s)', (url) => {
    expect(
      readAutomationConfig({ ...configured, SCHEDULER_URL: url }),
    ).toBeNull();
  });

  it('exige le Bearer dédié (jamais le secret inverse)', () => {
    expect(isAutomationAuthorized(`Bearer ${tickSecret}`, tickSecret)).toBe(
      true,
    );
    expect(
      isAutomationAuthorized(`Bearer ${registrationSecret}`, tickSecret),
    ).toBe(false);
    expect(isAutomationAuthorized(tickSecret, tickSecret)).toBe(false);
    expect(isAutomationAuthorized(undefined, tickSecret)).toBe(false);
  });
});

describe('POST /internal/automation/tick (HTTP réel, sans réseau externe)', () => {
  let app: INestApplication;
  let secret: string | null;
  let tick: jest.Mock;

  beforeAll(async () => {
    tick = jest.fn();
    const module = await Test.createTestingModule({
      controllers: [AutomationController],
      providers: [
        {
          provide: AutomationService,
          useValue: {
            get tickSecret() {
              return secret;
            },
            tick,
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    secret = tickSecret;
    tick.mockReset().mockResolvedValue({ nextWakeAt: 1_798_000_000_000 });
  });

  afterAll(async () => app.close());

  it('rend 404 tant que le pont est désactivé', async () => {
    secret = null;
    await request(app.getHttpServer() as App)
      .post('/internal/automation/tick')
      .set('Authorization', `Bearer ${tickSecret}`)
      .expect(404);
    expect(tick).not.toHaveBeenCalled();
  });

  it('rejette un appel sans jeton ou avec un mauvais jeton', async () => {
    const server = app.getHttpServer() as App;
    await request(server).post('/internal/automation/tick').expect(401);
    await request(server)
      .post('/internal/automation/tick')
      .set('Authorization', `Bearer ${registrationSecret}`)
      .expect(401);
    expect(tick).not.toHaveBeenCalled();
  });

  it('n’expose que la prochaine échéance avec authentification correcte', async () => {
    await request(app.getHttpServer() as App)
      .post('/internal/automation/tick')
      .set('Authorization', `Bearer ${tickSecret}`)
      .send({})
      .expect('Cache-Control', 'no-store')
      .expect(200, { nextWakeAt: 1_798_000_000_000 });
    expect(tick).toHaveBeenCalledTimes(1);
  });

  it('renvoie 503 pour demander au Worker de réessayer', async () => {
    tick.mockRejectedValueOnce(new ServiceUnavailableException());
    await request(app.getHttpServer() as App)
      .post('/internal/automation/tick')
      .set('Authorization', `Bearer ${tickSecret}`)
      .expect(503);
  });
});

describe('AutomationService (travail simulé)', () => {
  const later = new Date(Date.now() + 10 * 60_000);

  function create() {
    const scheduler = {
      enabled: true,
      busy: false,
      nextWakeAt: later,
      tick: jest.fn().mockResolvedValue(null),
    };
    const maintenance = {
      enabled: true,
      runDailyOnce: jest.fn().mockResolvedValue({
        nextWakeAt: new Date(later.getTime() + 60_000),
      }),
    };
    const service = new AutomationService(
      scheduler as unknown as NotificationsSchedulerService,
      maintenance as unknown as MaintenanceService,
      new CareChanges(),
    );
    return { service, scheduler, maintenance };
  }

  it('prend le prochain rappel et ne relit pas la maintenance avant son échéance', async () => {
    const { service, scheduler, maintenance } = create();
    const first = await service.tick();
    const second = await service.tick();
    expect(first).toEqual({ nextWakeAt: later.getTime() });
    expect(second).toEqual(first);
    expect(scheduler.tick).toHaveBeenCalledTimes(2);
    expect(maintenance.runDailyOnce).toHaveBeenCalledTimes(1);
  });

  it('laisse le worker réessayer en cas de passage local occupé ou d’erreur', async () => {
    const { service, scheduler, maintenance } = create();
    scheduler.busy = true;
    await expect(service.tick()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    scheduler.busy = false;
    scheduler.tick.mockRejectedValueOnce(new Error('panne'));
    await expect(service.tick()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(maintenance.runDailyOnce).not.toHaveBeenCalled();
  });

  it('n’interroge ni rappels ni maintenance quand les deux sont suspendus', async () => {
    const { service, scheduler, maintenance } = create();
    scheduler.enabled = false;
    maintenance.enabled = false;
    await expect(service.tick()).resolves.toEqual({ nextWakeAt: null });
    expect(scheduler.tick).not.toHaveBeenCalled();
    expect(maintenance.runDailyOnce).not.toHaveBeenCalled();
  });
});

describe('inscription auprès du Worker (réseau simulé)', () => {
  const priorEnv = process.env;
  const now = new Date('2027-01-02T10:00:00Z');
  let service: AutomationService;

  beforeEach(() => {
    process.env = { ...priorEnv, ...configured, NODE_ENV: 'development' };
    jest.useFakeTimers();
    jest.setSystemTime(now);
  });

  afterEach(() => {
    service.onApplicationShutdown();
    jest.restoreAllMocks();
    jest.useRealTimers();
    process.env = priorEnv;
  });

  function setup() {
    const scheduler = {
      enabled: true,
      busy: false,
      nextWakeAt: new Date(now.getTime() + 10 * 60_000),
      tick: jest.fn().mockResolvedValue(null),
    };
    const changes = new CareChanges();
    service = new AutomationService(
      scheduler as unknown as NotificationsSchedulerService,
      { enabled: false } as unknown as MaintenanceService,
      changes,
    );
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(new Response(null, { status: 204 })),
      );
    service.onApplicationBootstrap();
    return { scheduler, changes, fetcher };
  }

  it('regroupe les changements et transmet uniquement une date avec le secret inverse', async () => {
    const { scheduler, changes, fetcher } = setup();
    changes.mark('compte-a');
    changes.mark('compte-b');
    await jest.advanceTimersByTimeAsync(1_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.body).toBe(
      JSON.stringify({ nextWakeAt: now.getTime() + 60_000 }),
    );
    expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: `Bearer ${registrationSecret}`,
    });
    expect(scheduler.tick).not.toHaveBeenCalled();

    // Un calcul plus proche que l'alarme connue avance bien la prochaine échéance.
    scheduler.nextWakeAt = new Date(now.getTime() + 10_000);
    changes.reconciled();
    await jest.advanceTimersByTimeAsync(1_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1][1]?.body).toBe(
      JSON.stringify({ nextWakeAt: now.getTime() + 10_000 }),
    );
    // Une échéance plus tardive ne repousse jamais l'alarme déjà prévue.
    scheduler.nextWakeAt = new Date(now.getTime() + 120_000);
    changes.reconciled();
    await jest.advanceTimersByTimeAsync(1_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('réessaie une inscription en échec sans lire la base', async () => {
    const { scheduler, fetcher } = setup();
    fetcher.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await jest.advanceTimersByTimeAsync(1_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(5_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(scheduler.tick).not.toHaveBeenCalled();
  });
});
