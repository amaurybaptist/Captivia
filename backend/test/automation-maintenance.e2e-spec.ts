import { MaintenanceService } from '../src/maintenance/maintenance.service';
import type { MaintenanceResult } from '../src/maintenance/maintenance.service';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * PostgreSQL réel, base jetable de la CI ; aucun soin ni e-mail envoyé.
 * Le simulateur du job métier n'occulte pas les opérations SQL de réservation.
 */
describe('Réservation durable de la maintenance quotidienne', () => {
  const prisma = new PrismaService();
  const wake = new Date('2032-03-15T10:00:00Z');
  const due = new Date('2032-03-15T03:41:00Z');
  const next = new Date('2032-03-16T03:41:00Z');
  const result = { locked: true } as MaintenanceResult;

  beforeAll(async () => prisma.$connect());
  afterAll(async () => {
    await prisma.$executeRaw`DELETE FROM "AutomationJobState" WHERE "name" = 'maintenance'`;
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await prisma.$executeRaw`DELETE FROM "AutomationJobState" WHERE "name" = 'maintenance'`;
  });

  it('deux instances au réveil : une seule exécution, durable même après redémarrage', async () => {
    const a = new MaintenanceService(prisma);
    const b = new MaintenanceService(prisma);
    const runA = jest.spyOn(a, 'runOnce').mockResolvedValue(result);
    const runB = jest.spyOn(b, 'runOnce').mockResolvedValue(result);
    await Promise.all([a.runDailyOnce(wake), b.runDailyOnce(wake)]);
    expect(runA.mock.calls.length + runB.mock.calls.length).toBe(1);

    const row = await prisma.$queryRaw<
      { lastCompletedAt: Date; leaseUntil: Date | null }[]
    >`
      SELECT "lastCompletedAt", "leaseUntil" FROM "AutomationJobState"
      WHERE "name" = 'maintenance'
    `;
    expect(row).toEqual([{ lastCompletedAt: due, leaseUntil: null }]);
    // Nouvelle instance après une nouvelle veille, même jour : pas de doublon.
    const restarted = new MaintenanceService(prisma);
    const run = jest.spyOn(restarted, 'runOnce').mockResolvedValue(result);
    await expect(restarted.runDailyOnce(wake)).resolves.toEqual({
      nextWakeAt: next,
    });
    expect(run).not.toHaveBeenCalled();
    // L'échéance du lendemain est indépendante et reste due.
    await restarted.runDailyOnce(next);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('récupère une réservation abandonnée après 15 minutes', async () => {
    await prisma.$executeRaw`
      INSERT INTO "AutomationJobState" ("name", "lastCompletedAt", "leaseUntil")
      VALUES ('maintenance', NULL, ${new Date(wake.getTime() + 15 * 60_000)})
    `;
    const service = new MaintenanceService(prisma);
    const run = jest.spyOn(service, 'runOnce').mockResolvedValue(result);
    const pending = await service.runDailyOnce(wake);
    expect(pending.nextWakeAt).toEqual(new Date(wake.getTime() + 15 * 60_000));
    expect(run).not.toHaveBeenCalled();
    await service.runDailyOnce(pending.nextWakeAt);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
