import { Injectable } from '@nestjs/common';
import { AnimalsService } from '../animals/animals.service';
import { readCarnet } from './carnet-file';

/**
 * Reprise d'un carnet exporté par Captivia : restaurer un animal supprimé, ou remettre son carnet à
 * son nouveau propriétaire. Toujours un nouvel animal, dans la limite de la formule.
 */
@Injectable()
export class CarnetImportService {
  constructor(private readonly animals: AnimalsService) {}

  /** Ce que l'import reprendrait, sans rien écrire. */
  preview(file: unknown) {
    const { animal, counts } = readCarnet(file);
    const { photos, ...identity } = animal;
    return {
      animal: { ...identity, hasPhoto: !!photos?.length },
      sections: counts,
    };
  }

  /** L'animal et tout son carnet, ou rien : une seule transaction. */
  async import(userId: string, file: unknown) {
    const { animal, data, counts } = readCarnet(file);
    const created = await this.animals.create(
      userId,
      animal,
      async (tx, animalId) => {
        const own = <T extends object>(rows: T[]) =>
          rows.map((row) => ({ ...row, animalId }));
        await tx.animalHealthRecord.createMany({
          data: own(data.healthRecords),
        });
        await tx.animalMeasurement.createMany({ data: own(data.measurements) });
        await tx.vaccination.createMany({ data: own(data.vaccinations) });
        await tx.medication.createMany({ data: own(data.medications) });
        await tx.vetAppointment.createMany({ data: own(data.vetAppointments) });
        await tx.breedingRecord.createMany({ data: own(data.breedingRecords) });
        await tx.routine.createMany({ data: own(data.routines) });
        await tx.environmentReading.createMany({
          data: own(data.environmentReadings),
        });
        await tx.actionLog.createMany({ data: own(data.actionLogs) });
      },
    );
    return { animal: created, sections: counts };
  }
}
