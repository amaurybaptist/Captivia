import { dailyMaintenanceWindow } from './maintenance-schedule';
import { MaintenanceService } from './maintenance.service';
import { PrismaService } from '../prisma/prisma.service';
import type { MaintenanceResult } from './maintenance.service';

const due = new Date('2027-06-15T03:41:00Z');
const next = new Date('2027-06-16T03:41:00Z');

describe('maintenance de rattrapage', () => {
  it('rattrape hier avant 03:41, aujourd’hui dès 03:41 UTC', () => {
    expect(dailyMaintenanceWindow(new Date('2027-06-15T03:40:59Z'))).toEqual({
      due: new Date('2027-06-14T03:41:00Z'),
      next: due,
    });
    expect(dailyMaintenanceWindow(due)).toEqual({ due, next });
  });

  function setup() {
    const query = jest.fn();
    const execute = jest
      .fn<Promise<number>, [TemplateStringsArray, ...unknown[]]>()
      .mockResolvedValue(1);
    const service = new MaintenanceService({
      $queryRaw: query,
      $executeRaw: execute,
    } as unknown as PrismaService);
    const result = { locked: true } as MaintenanceResult;
    const run = jest.spyOn(service, 'runOnce').mockResolvedValue(result);
    return { service, query, execute, run, result };
  }

  it('réserve et termine la dernière échéance au réveil, puis refuse le doublon', async () => {
    const { service, query, execute, run, result } = setup();
    const wake = new Date('2027-06-15T10:00:00Z');
    query
      .mockResolvedValueOnce([{ name: 'maintenance' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ lastCompletedAt: due, leaseUntil: null }]);
    await expect(service.runDailyOnce(wake)).resolves.toEqual({
      nextWakeAt: next,
      result,
    });
    expect(execute.mock.calls[0]).toContainEqual(due);
    await expect(service.runDailyOnce(wake)).resolves.toEqual({
      nextWakeAt: next,
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('attend l’expiration de la réservation si une autre instance travaille', async () => {
    const { service, query, run } = setup();
    const lease = new Date('2027-06-15T10:10:00Z');
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ lastCompletedAt: null, leaseUntil: lease }]);
    await expect(
      service.runDailyOnce(new Date('2027-06-15T10:00:00Z')),
    ).resolves.toEqual({ nextWakeAt: lease });
    expect(run).not.toHaveBeenCalled();
  });

  it('libère sa réservation en cas d’échec pour permettre le prochain essai', async () => {
    const { service, query, execute, run } = setup();
    query.mockResolvedValueOnce([{ name: 'maintenance' }]);
    run.mockRejectedValueOnce(new Error('panne'));
    await expect(service.runDailyOnce(due)).rejects.toThrow('panne');
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0][0].join('')).toContain('"leaseUntil" = NULL');
  });
});
