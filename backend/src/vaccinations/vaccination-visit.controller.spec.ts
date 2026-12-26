import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AnimalsService } from '../animals/animals.service';
import { PrismaService } from '../prisma/prisma.service';
import type { MailService } from '../mail/mail.service';
import type { VaccineLabelService } from './vaccine-label.service';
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
    const approved = jest.fn().mockResolvedValue({ count: 1 });
    const vet = jest.fn().mockResolvedValue({
      fullName: 'Verified Vet',
      country: 'BE',
      registrationNumber: '12345',
    });
    const attempt = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      vaccinationVisit: { deleteMany },
      vaccination: { create },
      verifiedVeterinarian: { updateMany: approved, findUnique: vet },
    };
    const findUnique = jest.fn().mockResolvedValue({
      animalId: 'animal',
      professionalId: 'vet',
      animal: { userId: 'owner' },
    });
    const prisma = {
      vaccinationVisit: { findUnique, updateMany: attempt },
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
      controller: new VaccinationVisitGuestController(
        prisma,
        animals,
        {} as MailService,
        {} as VaccineLabelService,
      ),
      attempt,
      approved,
      create,
      deleteMany,
      findUnique,
    };
  };

  it('uses the hash and consumes the link before creating the same-owner vaccination with its reminder date', async () => {
    const { controller, create, deleteMany, findUnique } = make(1);
    await expect(controller.submit(dto)).resolves.toEqual({
      saved: true,
      verified: false,
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/) },
      select: {
        animalId: true,
        professionalId: true,
        animal: { select: { userId: true } },
      },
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
  it('uses the verified register name and number, not the typed name, only when the code is consumed', async () => {
    const { controller, create, deleteMany } = make(1);
    await expect(
      controller.submit({ ...dto, professionalCode: '12345678' }),
    ).resolves.toEqual({ saved: true, verified: true });
    expect(deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        professionalId: 'vet',
        challengeHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        vetName: 'Verified Vet',
        professionalNumber: '12345',
        professionalVerifiedAt: expect.any(Date),
      }),
    });
  });
  it('rejects a wrong code and never falls back to a purported verified act', async () => {
    const { controller, create, attempt } = make(0);
    await expect(
      controller.submit({ ...dto, professionalCode: '12345678' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(attempt).toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
  it('rejects a revoked professional', async () => {
    const { controller, create, approved } = make(1);
    approved.mockResolvedValue({ count: 0 });
    await expect(
      controller.submit({ ...dto, professionalCode: '12345678' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(create).not.toHaveBeenCalled();
  });
  it('sends a code exclusively to the registered address and stores only its hash', async () => {
    const email = 'vet@example.invalid';
    const findUnique = jest.fn().mockResolvedValue({ id: 'vet', email });
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const challenge = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      verifiedVeterinarian: { findUnique, updateMany },
      vaccinationVisit: { updateMany: challenge },
    };
    const prisma = {
      vaccinationVisit: {
        findUnique: jest.fn().mockResolvedValue({
          expiresAt: new Date(Date.now() + 10000),
          animal: { name: 'Max', archivedAt: null },
        }),
      },
      $transaction: (callback: (client: typeof tx) => Promise<unknown>) =>
        callback(tx),
    } as unknown as PrismaService;
    const send = jest.fn().mockResolvedValue({ sent: true, simulated: false });
    const controller = new VaccinationVisitGuestController(
      prisma,
      {} as AnimalsService,
      { simulated: false, send } as unknown as MailService,
      {} as VaccineLabelService,
    );
    await expect(
      controller.code({ token, email: 'VET@example.invalid', locale: 'fr' }),
    ).resolves.toEqual({ requested: true });
    expect(findUnique).toHaveBeenCalledWith({ where: { email } });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: email,
        text: expect.stringMatching(/\d{8}/),
      }),
    );
    expect(challenge).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          challengeHash: expect.stringMatching(/^[a-f0-9]{64}$/),
          challengeAttempts: 0,
        }),
      }),
    );
  });

  it('refuses to pretend a simulated mail transport sent a code', async () => {
    const controller = new VaccinationVisitGuestController(
      {} as PrismaService,
      {} as AnimalsService,
      { simulated: true } as MailService,
      {} as VaccineLabelService,
    );
    await expect(
      controller.code({ token, email: 'vet@example.invalid', locale: 'fr' }),
    ).rejects.toMatchObject({ status: 503 });
  });
});
