import { NotFoundException } from '@nestjs/common';
import { AnimalsService } from '../animals/animals.service';
import { PrismaService } from '../prisma/prisma.service';
import { VaccinationVisitGuestController } from './vaccination-visit.controller';

describe('vaccination visit link', () => {
  const token = 'a'.repeat(64);
  const dto = {
    token,
    name: 'Vaccine',
    date: '2020-01-01',
    nextDueDate: '2027-01-01',
    vetName: 'Practice',
    batchNumber: 'LOT',
  };
  const make = (count: number) => {
    const create = jest.fn().mockResolvedValue({});
    const deleteMany = jest.fn().mockResolvedValue({ count });
    const tx = { vaccinationVisit: { deleteMany }, vaccination: { create } };
    const findUnique = jest
      .fn()
      .mockResolvedValue({ animalId: 'animal', animal: { userId: 'owner' } });
    const prisma = {
      vaccinationVisit: { findUnique },
    } as unknown as PrismaService;
    const animals = {
      editRecord: jest
        .fn()
        .mockImplementation(
          (
            _id: string,
            _user: string,
            callback: (client: typeof tx) => Promise<unknown>,
          ) => callback(tx),
        ),
    } as unknown as AnimalsService;
    return {
      controller: new VaccinationVisitGuestController(prisma, animals),
      create,
      deleteMany,
      findUnique,
    };
  };

  it('uses the hash and consumes the link before creating the same-owner vaccination with its reminder date', async () => {
    const { controller, create, deleteMany, findUnique } = make(1);
    await expect(controller.submit(dto)).resolves.toEqual({ saved: true });
    expect(findUnique).toHaveBeenCalledWith({
      where: { tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/) },
      select: { animalId: true, animal: { select: { userId: true } } },
    });
    expect(deleteMany).toHaveBeenCalledWith({
      where: {
        animalId: 'animal',
        tokenHash: expect.any(String),
        expiresAt: { gt: expect.any(Date) },
      },
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        animalId: 'animal',
        nextDueDate: new Date('2027-01-01'),
        visitSubmittedAt: expect.any(Date),
      }),
    });
  });

  it('rejects a used, expired or revoked link without creating an entry', async () => {
    const { controller, create } = make(0);
    await expect(controller.submit(dto)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('does not disclose an archived animal', async () => {
    const { controller, findUnique } = make(1);
    findUnique.mockResolvedValue({
      expiresAt: new Date(Date.now() + 10000),
      animal: { name: 'Private', archivedAt: new Date() },
    });
    await expect(controller.view({ token })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
