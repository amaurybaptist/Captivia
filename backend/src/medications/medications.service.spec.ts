import { BadRequestException } from '@nestjs/common';
import { MedicationsService } from './medications.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { AnimalsService } from '../animals/animals.service';

/** Date de fin d'un traitement : jamais avant la date de début (même règle que les vaccins). */
describe('MedicationsService — dates', () => {
  const existing = {
    id: 'med-1',
    animalId: 'a1',
    startDate: new Date('2026-10-01T00:00:00Z'),
    endDate: null,
    frequency: 'every_x_hours',
    intervalHours: 8,
    intervalCount: null,
    times: ['07:00'],
  };
  const prisma = {
    medication: {
      create: jest.fn().mockResolvedValue({ id: 'med-1' }),
      update: jest.fn().mockResolvedValue({ id: 'med-1' }),
      findFirst: jest.fn().mockResolvedValue(existing),
    },
  };
  const animals = {
    assertOwned: jest.fn().mockResolvedValue({ archivedAt: null }),
    assertWritable: jest.fn().mockResolvedValue(undefined),
    editRecord: jest.fn(
      (_a: string, _u: string, work: (tx: unknown) => unknown) => work(prisma),
    ),
  };
  const service = new MedicationsService(
    prisma as unknown as PrismaService,
    animals as unknown as AnimalsService,
  );
  const base = {
    name: 'Métacam',
    dose: '0,5',
    frequency: 'daily' as const,
    startDate: '2026-10-05',
  };

  beforeEach(() => jest.clearAllMocks());

  it('création : fin avant début → 400, rien n’est enregistré', async () => {
    await expect(
      service.create('a1', 'u1', { ...base, endDate: '2026-10-04' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.medication.create).not.toHaveBeenCalled();
  });

  it('création : fin le jour du début → acceptée', async () => {
    await service.create('a1', 'u1', { ...base, endDate: '2026-10-05' });
    expect(prisma.medication.create).toHaveBeenCalled();
  });

  it('modification : fin avant le début enregistré → 400', async () => {
    await expect(
      service.update('a1', 'med-1', 'u1', { endDate: '2026-09-30' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.medication.update).not.toHaveBeenCalled();
  });

  it('modification sans date (arrêt du traitement) : jamais bloquée', async () => {
    prisma.medication.findFirst.mockResolvedValueOnce({
      ...existing,
      endDate: new Date('2026-09-01T00:00:00Z'),
    });
    await service.update('a1', 'med-1', 'u1', { active: false });
    expect(prisma.medication.update).toHaveBeenCalled();
  });

  it.each([
    ['every_x_hours', 'intervalHours'],
    ['every_x_days', 'intervalCount'],
    ['every_x_months', 'intervalCount'],
  ] as const)(
    'création : %s sans %s → 400 (jamais un rythme deviné)',
    async (frequency, _missing) => {
      await expect(
        service.create('a1', 'u1', { ...base, frequency }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.medication.create).not.toHaveBeenCalled();
    },
  );

  it('création : type, heures triées, intervalle étranger à la fréquence effacé', async () => {
    await service.create('a1', 'u1', {
      ...base,
      kind: 'dewormer',
      frequency: 'every_x_months',
      intervalCount: 3,
      intervalHours: 8,
      times: ['20:00', '08:00'],
    });
    expect(prisma.medication.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        kind: 'dewormer',
        frequency: 'every_x_months',
        intervalCount: 3,
        intervalHours: null,
        times: ['08:00', '20:00'],
      }) as unknown,
    });
  });

  it('modification : quitter « toutes les N heures » efface l’intervalle, même absent de la requête', async () => {
    await service.update('a1', 'med-1', 'u1', { frequency: 'daily' });
    expect(prisma.medication.update).toHaveBeenCalledWith({
      where: { id: 'med-1' },
      data: {
        frequency: 'daily',
        intervalHours: null,
        intervalCount: null,
        times: ['07:00'],
        professionalVerifiedAt: null,
        professionalNumber: null,
        professionalCountry: null,
        professionalName: null,
      },
    });
  });

  it('modification : intervalle effacé alors que la fréquence l’exige → 400', async () => {
    await expect(
      service.update('a1', 'med-1', 'u1', { intervalHours: null }),
    ).rejects.toThrow(BadRequestException);
  });

  it('dates : le jour écrit est gardé, quel que soit le décalage horaire envoyé', async () => {
    await service.create('a1', 'u1', {
      ...base,
      startDate: '2026-10-05T22:00:00-04:00',
    });
    expect(prisma.medication.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        startDate: new Date('2026-10-05T00:00:00.000Z'),
      }) as unknown,
    });
  });
});
