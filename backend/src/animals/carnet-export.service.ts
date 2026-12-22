import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AnimalsService } from './animals.service';

/** Reconnu par « Importer un carnet » (`src/carnet-import`). Version : à augmenter si une rubrique change de forme. */
export const CARNET_FORMAT = 'captivia-carnet';
export const CARNET_VERSION = 1;

/** Slugifie un nom pour le nom de fichier d'export (ex. "Rango" → "rango"). */
function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // retire les accents
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return slug || 'animal';
}

/** `undefined` : absent du JSON. */
const PRIVATE_FIELDS = {
  userId: undefined,
  publicSlug: undefined,
  publicEnabled: undefined,
  publicShowHealth: undefined,
  lostSince: undefined,
  lostPlace: undefined,
  lostMessage: undefined,
  lostContact: undefined,
};

/**
 * Export du carnet de santé complet d'un animal (JSON).
 * Pas de PDF pour l'instant : le frontend pourra imprimer ce JSON (documenté
 * dans le module). Format : { format, version, exportedAt, animal, sections: {...} }.
 * Le fichier peut suivre l'animal chez un nouveau propriétaire : ni compte, ni lien public, ni avis
 * de recherche n'y figurent.
 */
@Injectable()
export class CarnetExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animalsService: AnimalsService,
  ) {}

  async exportCarnet(animalId: string, userId: string) {
    // Vérifie l'existence + l'ownership (404 / 403)
    const animal = await this.animalsService.findOne(animalId, userId);

    const [
      healthRecords,
      measurements,
      vaccinations,
      medications,
      vetAppointments,
      breedingRecords,
      routines,
      actionLogs,
      environmentReadings,
    ] = await Promise.all([
      this.prisma.animalHealthRecord.findMany({
        where: { animalId },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.animalMeasurement.findMany({
        where: { animalId },
        orderBy: [{ measuredAt: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.vaccination.findMany({
        where: { animalId },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.medication.findMany({
        where: { animalId },
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.vetAppointment.findMany({
        where: { animalId },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      }),
      // Exporté même sans Premium : ces données restent celles du propriétaire.
      this.prisma.breedingRecord.findMany({
        where: { animalId },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.routine.findMany({
        where: { animalId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.actionLog.findMany({
        where: { animalId },
        orderBy: { doneAt: 'desc' },
        take: 100, // historique limité à 100 entrées
      }),
      this.prisma.environmentReading.findMany({
        where: { animalId },
        orderBy: { takenAt: 'desc' },
        take: 2000, // plafond d'une rubrique à l'import
      }),
    ]);

    const slug = animal.publicSlug ?? slugify(animal.name);
    return {
      filename: `carnet-${slug}.json`,
      payload: {
        format: CARNET_FORMAT,
        version: CARNET_VERSION,
        exportedAt: new Date().toISOString(),
        animal: { ...animal, ...PRIVATE_FIELDS },
        sections: {
          healthRecords,
          measurements,
          vaccinations,
          medications,
          vetAppointments,
          breedingRecords,
          routines,
          actionLogs,
          environmentReadings,
        },
      },
    };
  }
}
