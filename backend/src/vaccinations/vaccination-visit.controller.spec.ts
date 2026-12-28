import {
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AnimalsService } from '../animals/animals.service';
import { PrismaService } from '../prisma/prisma.service';
import type { MailService } from '../mail/mail.service';
import type { VaccineLabelService } from './vaccine-label.service';
import {
  VaccinationVisitController,
  VaccinationVisitGuestController,
} from './vaccination-visit.controller';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { PremiumGuard } from '../common/guards/premium.guard';

describe('QR vétérinaire Premium', () => {
  const guards = (handler: object): unknown[] =>
    (Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[] | undefined) ??
    [];
  const method = (prototype: object, key: string): object =>
    Object.getOwnPropertyDescriptor(prototype, key)?.value as object;
  it('protège seulement l’émission, jamais la révocation ou la lecture d’un QR actif', () => {
    expect(
      guards(method(VaccinationVisitController.prototype, 'create')),
    ).toContain(PremiumGuard);
    expect(
      guards(method(VaccinationVisitController.prototype, 'revoke')),
    ).not.toContain(PremiumGuard);
    expect(
      guards(method(VaccinationVisitController.prototype, 'label')),
    ).not.toContain(PremiumGuard);
    expect(guards(VaccinationVisitController)).not.toContain(PremiumGuard);
    expect(guards(VaccinationVisitGuestController)).not.toContain(PremiumGuard);
    expect(
      guards(method(VaccinationVisitGuestController.prototype, 'submit')),
    ).not.toContain(PremiumGuard);
  });
  it('refuse le compte gratuit et accepte un droit Premium effectif', () => {
    const context = (isPremium: boolean) =>
      ({
        switchToHttp: () => ({ getRequest: () => ({ user: { isPremium } }) }),
      }) as unknown as ExecutionContext;
    const guard = new PremiumGuard();
    expect(() => guard.canActivate(context(false))).toThrow(ForbiddenException);
    expect(guard.canActivate(context(true))).toBe(true);
  });
});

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
    const measurement = jest.fn().mockResolvedValue({});
    const appointment = jest.fn().mockResolvedValue({});
    const medication = jest.fn().mockResolvedValue({});
    const record = jest.fn().mockResolvedValue({});
    const notice = jest.fn().mockResolvedValue({ id: 'notice' });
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
      animalMeasurement: { create: measurement },
      vetAppointment: { create: appointment },
      medication: { create: medication },
      animalHealthRecord: { create: record },
      clinicalVisitNotice: { create: notice },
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
      measurement,
      appointment,
      medication,
      record,
      notice,
      approved,
      create,
      deleteMany,
      findUnique,
    };
  };

  it('uses the hash and consumes the link before creating the same-owner vaccination with its reminder date', async () => {
    const { controller, create, deleteMany, findUnique, notice } = make(1);
    await expect(controller.submit(dto)).resolves.toEqual({
      saved: true,
      verified: false,
    });
    expect(notice).toHaveBeenCalledWith({
      data: { userId: 'owner', animalId: 'animal' },
      select: { id: true },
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
  it('writes a consultation and its acts to canonical tables once, under the same verified QR', async () => {
    const {
      controller,
      create,
      measurement,
      appointment,
      medication,
      record,
      deleteMany,
    } = make(1);
    await expect(
      controller.submitCare({
        token,
        professionalCode: '12345678',
        date: '2020-01-01',
        reason: 'Control',
        vaccination: {
          name: 'Vaccine',
          date: '2020-01-01',
          batchNumber: 'LOT',
          nextDueDate: '2099-01-01',
        },
        measurement: { measuredAt: '2020-01-01', weightKg: 28.4 },
        medications: [
          {
            name: 'Treatment',
            dose: '1',
            frequency: 'daily',
            startDate: '2020-01-01',
            endDate: '2020-01-01',
          },
        ],
        records: [{ type: 'analysis', title: 'Test', date: '2020-01-01' }],
        followUp: '2099-01-01T10:00:00Z',
      }),
    ).resolves.toEqual({ saved: true, verified: true });
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(appointment).toHaveBeenCalledTimes(2);
    expect(appointment).toHaveBeenCalledWith({
      data: expect.objectContaining({
        animalId: 'animal',
        status: 'done',
        vetName: 'Verified Vet',
      }),
    });
    expect(appointment).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: 'scheduled' }),
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(measurement).toHaveBeenCalledWith({
      data: expect.objectContaining({
        weightKg: 28.4,
        professionalName: 'Verified Vet',
        professionalVerifiedAt: expect.any(Date),
      }),
    });
    expect(medication).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('does not create any clinical act after a link has been consumed', async () => {
    const { controller, appointment, measurement } = make(0);
    await expect(
      controller.submitCare({
        token,
        vetName: 'Practice',
        date: '2020-01-01',
        reason: 'Control',
        measurement: { measuredAt: '2020-01-01', weightKg: 2 },
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(appointment).not.toHaveBeenCalled();
    expect(measurement).not.toHaveBeenCalled();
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
