/**
 * Carnet de santé imprimable : types de l'export backend (`GET /users/me/animals/:id/carnet/export`)
 * et petites fonctions pures utilisées par la page `mes-animaux/[id]/carnet`.
 */
import type { ClinicalProvenance, Animal, AnimalMeasurement, BreedingRecord, Medication, VetAppointment, Vaccination } from './api';
import { dayKey, localDayKey } from './dates';

export interface CarnetHealthRecord extends ClinicalProvenance {
  id: string;
  type: string;
  title: string;
  date: string;
  notes?: string | null;
}

export interface CarnetExport {
  exportedAt?: string;
  animal: Animal;
  sections: {
    healthRecords?: CarnetHealthRecord[];
    measurements?: AnimalMeasurement[];
    vaccinations?: Vaccination[];
    medications?: Medication[];
    vetAppointments?: VetAppointment[];
    breedingRecords?: BreedingRecord[];
  };
}

export interface CarnetContact {
  name: string;
  locations: string[];
}

function time(value: string | null | undefined): number {
  const ms = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Traitements en cours ou à venir : actifs et dont la date de fin n'est pas passée. Le jour de fin
 * fait partie du traitement : « jusqu'au 12 » se donne encore le 12.
 */
export function currentMedications(medications: Medication[], now: Date = new Date()): Medication[] {
  const today = localDayKey(now);
  return medications.filter((m) => {
    if (!m.active) return false;
    const end = dayKey(m.endDate);
    return !end || end >= today;
  });
}

/** « Rage », « rage » et « Ráge  » désignent le même vaccin. */
function vaccineKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Une ligne par vaccin : l'injection la plus récente. C'est la seule dont l'échéance compte, une
 * injection refaite remplace la précédente dans les alertes, le résumé, la frise et la liste.
 */
export function currentBoosters(vaccinations: Vaccination[]): Vaccination[] {
  const latest = new Map<string, Vaccination>();
  for (const v of vaccinations) {
    const day = dayKey(v.date);
    if (!day) continue;
    const key = vaccineKey(v.name);
    const previous = latest.get(key);
    const previousDay = previous ? (dayKey(previous.date) ?? '') : '';
    // Deux lignes le même jour (une saisie sans rappel, une avec) : celle qui porte un rappel.
    if (!previous || day > previousDay || (day === previousDay && !previous.nextDueDate && !!v.nextDueDate)) latest.set(key, v);
  }
  return [...latest.values()];
}

/** Vétérinaires distincts (insensible à la casse) cités dans les vaccins et les rendez-vous. */
export function collectContacts(
  vaccinations: Vaccination[],
  appointments: VetAppointment[]
): CarnetContact[] {
  const byKey = new Map<string, CarnetContact>();
  const add = (rawName?: string | null, rawLocation?: string | null) => {
    const name = rawName?.trim();
    if (!name) return;
    const key = name.toLowerCase();
    const contact = byKey.get(key) ?? { name, locations: [] };
    const location = rawLocation?.trim();
    if (location && !contact.locations.includes(location)) contact.locations.push(location);
    byKey.set(key, contact);
  };
  vaccinations.forEach((v) => add(v.vetName));
  appointments.forEach((a) => add(a.vetName, a.location));
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Tri décroissant par date (le plus récent d'abord), sans muter le tableau d'origine. */
export function sortByDateDesc<T>(items: T[], getDate: (item: T) => string | null | undefined): T[] {
  return [...items].sort((a, b) => time(getDate(b)) - time(getDate(a)));
}
