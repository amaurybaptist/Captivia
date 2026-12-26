/**
 * Fiche animal et repères partagés : fonctions pures (alertes graduées, dernière pesée, conseil
 * « Bon à savoir », âge, poids). Aucun appel réseau ici : les pages chargent les données, ce module
 * les interprète. L'écran « Aujourd'hui » a les siennes dans `day.ts`.
 */
import { isWildSpecies } from '@/content/wild-species';
import type { AnimalMeasurement, BreedingEventType, BreedingRecord, Medication, Vaccination, VetAppointment } from './api';
import { currentBoosters, currentMedications } from './carnet';
import { dayKey, daysBetween, localDayKey } from './dates';
import { formatRange } from './units';
import { speciesDisplayName, type SpeciesDisplayName, type SpeciesNames } from './species';
import type { CareStatus } from '@/components/ui/CareTimeline';

export { formatWeight } from './weight';

/** Seuils (jours) des alertes : rappel de vaccin proche, pesée à refaire, pesée très ancienne. */
export const VACCINE_SOON_DAYS = 30;
export const WEIGHING_STALE_DAYS = 30;
export const WEIGHING_OLD_DAYS = 90;

function time(value: string | null | undefined): number {
  const ms = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(ms) ? NaN : ms;
}

/**
 * Écart en jours entre `now` et `value` (positif = dans le futur). Une date calendaire de l'API se
 * compte sur le jour écrit, un instant sur son jour local. `NaN` si la date est illisible.
 */
export function daysFrom(value: string | Date, now: Date = new Date()): number {
  const day = dayKey(value);
  return day ? daysBetween(localDayKey(now), day) : NaN;
}

// ---------------------------------------------------------------------------
// Alertes graduées
// ---------------------------------------------------------------------------

export type AlertKind = 'vaccineOverdue' | 'vaccineSoon' | 'treatment' | 'weighingOld' | 'weighingStale' | 'weighingNone';
export type AlertLevel = 'urgent' | 'warning' | 'info';

export interface AnimalAlert {
  kind: AlertKind;
  level: AlertLevel;
  animalId: string;
  animalName: string;
  /** Vaccin ou traitement concerné. */
  subject?: string;
  /** Date de référence (rappel, fin de traitement, dernière pesée). */
  date?: string;
  /** Jours avant (positif) ou depuis (négatif) la date de référence. */
  days?: number;
}

const LEVEL_RANK: Record<AlertLevel, number> = { urgent: 0, warning: 1, info: 2 };

export interface AlertInput {
  animal: { id: string; name: string };
  vaccinations?: Vaccination[] | null;
  medications?: Medication[] | null;
  measurements?: AnimalMeasurement[] | null;
}

/**
 * Alertes d'un animal, de la plus grave à la plus légère :
 *  - rappel de vaccin dépassé → urgent ; dans les 30 jours → à prévoir ;
 *  - traitement en cours → information ;
 *  - dernière pesée > 90 jours → à prévoir ; > 30 jours → information.
 * Une collection `null` (non chargée, verrouillée) ne produit aucune alerte.
 */
export function animalAlerts({ animal, vaccinations, medications, measurements }: AlertInput, now: Date = new Date()): AnimalAlert[] {
  const base = { animalId: animal.id, animalName: animal.name };
  const alerts: AnimalAlert[] = [];

  for (const v of currentBoosters(vaccinations ?? [])) {
    if (!v.nextDueDate) continue;
    const days = daysFrom(v.nextDueDate, now);
    if (days < 0) alerts.push({ ...base, kind: 'vaccineOverdue', level: 'urgent', subject: v.name, date: v.nextDueDate, days });
    else if (days <= VACCINE_SOON_DAYS) alerts.push({ ...base, kind: 'vaccineSoon', level: 'warning', subject: v.name, date: v.nextDueDate, days });
  }

  if (medications) {
    for (const m of currentMedications(medications, now)) {
      if (daysFrom(m.startDate, now) > 0) continue;
      alerts.push({ ...base, kind: 'treatment', level: 'info', subject: m.name, date: m.endDate ?? undefined, days: m.endDate ? daysFrom(m.endDate, now) : undefined });
    }
  }

  if (measurements) {
    const last = lastWeighing(measurements);
    if (last) {
      const days = -daysFrom(last.measuredAt, now);
      if (days > WEIGHING_OLD_DAYS) alerts.push({ ...base, kind: 'weighingOld', level: 'warning', date: last.measuredAt, days: -days });
      else if (days > WEIGHING_STALE_DAYS) alerts.push({ ...base, kind: 'weighingStale', level: 'info', date: last.measuredAt, days: -days });
    } else {
      alerts.push({ ...base, kind: 'weighingNone', level: 'info' });
    }
  }

  return sortAlerts(alerts);
}

/** Tri par gravité, puis par échéance la plus proche (retards les plus anciens d'abord). */
export function sortAlerts(alerts: AnimalAlert[]): AnimalAlert[] {
  return [...alerts].sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || (a.days ?? 0) - (b.days ?? 0));
}

// ---------------------------------------------------------------------------
// Mesures, âge, rendez-vous
// ---------------------------------------------------------------------------

/** Dernière mesure portant un poids (ou null). */
export function lastWeighing(measurements: AnimalMeasurement[]): (AnimalMeasurement & { weightKg: number }) | null {
  let best: (AnimalMeasurement & { weightKg: number }) | null = null;
  for (const m of measurements) {
    if (typeof m.weightKg !== 'number' || Number.isNaN(time(m.measuredAt))) continue;
    if (!best || time(m.measuredAt) > time(best.measuredAt)) best = m as AnimalMeasurement & { weightKg: number };
  }
  return best;
}

/** Variation entre les deux dernières pesées, en kg au dixième de gramme (null s'il en manque une). */
export function weightTrend(measurements: AnimalMeasurement[]): number | null {
  const weighed = measurements
    .filter((m) => typeof m.weightKg === 'number' && !Number.isNaN(time(m.measuredAt)))
    .sort((a, b) => time(b.measuredAt) - time(a.measuredAt));
  if (weighed.length < 2) return null;
  return Math.round(((weighed[0].weightKg as number) - (weighed[1].weightKg as number)) * 10_000) / 10_000;
}

export type AgeUnit = 'year' | 'month' | 'week' | 'day';
export interface Age {
  value: number;
  unit: AgeUnit;
}

/**
 * Âge en années révolues, en mois sous un an, en semaines puis en jours pour un nouveau-né (null
 * sans date de naissance valide). La naissance est une date calendaire : pas de décalage de fuseau.
 */
export function ageOf(birthDate: string | null | undefined, now: Date = new Date()): Age | null {
  const birth = dayKey(birthDate);
  const today = localDayKey(now);
  if (!birth || birth > today) return null;
  const [by, bm, bd] = birth.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  const months = (ty - by) * 12 + (tm - bm) - (td < bd ? 1 : 0);
  if (months >= 12) return { value: Math.floor(months / 12), unit: 'year' };
  if (months >= 1) return { value: months, unit: 'month' };
  const days = daysBetween(birth, today);
  return days >= 7 ? { value: Math.floor(days / 7), unit: 'week' } : { value: days, unit: 'day' };
}

export function formatAge(age: Age, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'unit', unit: age.unit, unitDisplay: 'long' }).format(age.value);
}

/** « il y a 12 jours », « aujourd'hui », « dans 3 jours » (Intl.RelativeTimeFormat). */
export function formatRelativeDays(days: number, locale: string): string {
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day');
}

/** Prochain rendez-vous vétérinaire prévu (statut `scheduled`, date à venir). */
export function nextAppointment(appointments: VetAppointment[], now: Date = new Date()): VetAppointment | null {
  return (
    [...appointments]
      .filter((a) => a.status === 'scheduled' && time(a.date) >= now.getTime() - 3_600_000)
      .sort((a, b) => time(a.date) - time(b.date))[0] ?? null
  );
}

// ---------------------------------------------------------------------------
// Fiche espèce : nom, binôme latin, conseil
// ---------------------------------------------------------------------------

export interface SpeciesSheet {
  key?: number;
  scientificName?: string;
  /** Fiche Captivia : le nom français ; espèce de GBIF : le binôme latin. */
  canonicalName?: string;
  vernacularName?: string;
  names?: SpeciesNames | null;
  class?: string;
  /** Animal courant (« dog », « snake »…) : silhouette. */
  group?: string | null;
  profile?: { commonNameFr?: string | null; scientificName?: string | null; category?: string | null; description?: string | null } | null;
  /** Ligne SpeciesHabitat de l'API : plages chiffrées (°C, %), pas de texte libre. */
  habitat?: { tempMin?: number | null; tempMax?: number | null; humidityMin?: number | null; humidityMax?: number | null } | null;
}

export interface SpeciesHealthSheet {
  editorial?: {
    diseases?: Array<{ name: string; prevention?: string; whenToConsult?: string }>;
    /** Langue du texte : `fr` tant qu'il n'est pas traduit. */
    contentLocale?: string;
  } | null;
}

/** Nom latin sans l'autorité (« Boa constrictor Linnaeus, 1758 » → « Boa constrictor »). */
export function latinName(species: SpeciesSheet | null | undefined, fallback?: string): string | undefined {
  // `canonicalName` d'une fiche Captivia est un nom français : il s'affichait en italique latin.
  if (species?.profile) return species.profile.scientificName ?? species.scientificName ?? undefined;
  const canonical = species?.canonicalName?.trim();
  const genus = (name: string) => name.trim().split(/\s+/)[0].toLowerCase();
  if (canonical && (!species?.scientificName || genus(canonical) === genus(species.scientificName))) return canonical;
  const raw = species?.scientificName ?? fallback;
  if (!raw) return undefined;
  const words = raw.trim().split(/\s+/);
  return words.slice(0, words[2] && /^[a-z]/.test(words[2]) ? 3 : 2).join(' ');
}

/** Nom d'une fiche espèce, avec la langue à annoncer (à afficher avec `SpeciesName`). */
export function sheetDisplayName(species: SpeciesSheet | null | undefined, locale: string): SpeciesDisplayName | null {
  if (!species) return null;
  const display = speciesDisplayName(locale, species.profile?.commonNameFr ?? species.vernacularName, latinName(species) ?? '', species.names);
  return display.name ? display : null;
}

/** Nom courant, dans la langue de l'app s'il existe, sinon en français ; `undefined` : seulement un nom latin. */
export function commonName(species: SpeciesSheet | null | undefined, locale: string): string | undefined {
  const display = sheetDisplayName(species, locale);
  return display && !display.isLatin ? display.name : undefined;
}

export type SpeciesTip =
  | { kind: 'prevention'; text: string; topic: string }
  | { kind: 'habitat'; temperature?: string; humidity?: string };

/**
 * Conseil « Bon à savoir » tiré de la fiche espèce : la prévention de la première affection
 * décrite (GET /species/:id/health, `editorial.diseases[].prevention`), sinon les repères
 * d'ambiance de l'habitat (GET /species/:id, `habitat.tempMin/tempMax/humidityMin/humidityMax`),
 * mis en forme dans la locale (« 26–32 °C »). Un texte resté en français n'est pas glissé dans une
 * app en allemand : les chiffres de l'habitat le remplacent. Null s'il n'y a rien de sourcé.
 */
export function speciesTip(
  species: SpeciesSheet | null | undefined,
  health: SpeciesHealthSheet | null | undefined,
  locale = 'fr',
): SpeciesTip | null {
  // Un animal sauvage n'a pas de conseils de soins à la maison.
  if (isWildSpecies(latinName(species))) return null;
  const readable = (health?.editorial?.contentLocale ?? 'fr') === locale;
  const disease = readable ? health?.editorial?.diseases?.find((d) => d.prevention?.trim()) : undefined;
  if (disease?.prevention) return { kind: 'prevention', text: disease.prevention.trim(), topic: disease.name };
  const habitat = species?.habitat;
  const temperature = formatRange(locale, habitat?.tempMin, habitat?.tempMax, '°C') ?? undefined;
  const humidity = formatRange(locale, habitat?.humidityMin, habitat?.humidityMax, '%') ?? undefined;
  if (temperature || humidity) return { kind: 'habitat', temperature, humidity };
  return null;
}

// ---------------------------------------------------------------------------
// Frise de la fiche animal (à partir des données déjà chargées par la fiche)
// ---------------------------------------------------------------------------

export type SheetEventKind = 'visit' | 'vaccine' | 'vaccineDue' | 'weighing' | 'health' | 'treatmentStart' | 'treatmentEnd' | 'breeding';

export interface SheetEvent {
  id: string;
  /** Instant ISO ; pour une date sans heure, midi local du jour (aucun décalage de fuseau). */
  date: string;
  allDay: boolean;
  title: string;
  detail?: string;
  status: CareStatus;
  kind: SheetEventKind;
}

export interface SheetTimelineInput {
  vetAppointments: VetAppointment[];
  vaccinations: Vaccination[];
  measurements: AnimalMeasurement[];
  healthRecords: Array<{ id: string; title: string; date: string; notes?: string | null }>;
  medications: Medication[];
  breeding?: BreedingRecord[];
}

/** Date calendaire → midi local du même jour (la frise trie et groupe des instants). */
function calendarNoon(value: string): string {
  return `${dayKey(value) ?? value.slice(0, 10)}T12:00:00`;
}

/**
 * Frise de la fiche : les 3 derniers repères (pesée, vaccin, acte de santé, reproduction, visite passée)
 * puis les 5 prochaines échéances (rendez-vous, rappels de vaccin, fin de traitement), dans
 * l'ordre chronologique. `weight` met en forme les pesées dans la locale de l'utilisateur.
 */
export function sheetTimeline(
  { vetAppointments, vaccinations, measurements, healthRecords, medications, breeding = [] }: SheetTimelineInput,
  now: Date = new Date(),
  weight: (kg: number) => string = (kg) => `${kg} kg`,
  breedingLabel: (type: BreedingEventType) => string = (type) => type,
  full = false,
  height: (cm: number) => string = (cm) => `${cm} cm`,
): SheetEvent[] {
  const events: SheetEvent[] = [];
  const statusOf = (date: string, allDay: boolean): CareStatus => {
    const days = daysFrom(new Date(date), now);
    if (days > 0) return 'planned';
    if (days < 0) return 'overdue';
    return allDay || time(date) >= now.getTime() - 3_600_000 ? 'due' : 'overdue';
  };

  for (const a of vetAppointments) {
    if (Number.isNaN(time(a.date))) continue;
    const status: CareStatus = a.status === 'done' ? 'done' : a.status === 'cancelled' ? 'skipped' : statusOf(a.date, false);
    // Un rendez-vous passé resté « prévu » n'est signalé que la semaine qui suit.
    if (!full && status === 'overdue' && daysFrom(a.date, now) < -7) continue;
    const dateOnly = a.status === 'done' && !!a.visitSubmittedAt;
    events.push({ id: `visit-${a.id}`, date: dateOnly ? calendarNoon(a.date) : a.date, allDay: dateOnly, title: a.vetName, detail: a.reason ?? a.location ?? undefined, status, kind: 'visit' });
  }
  const boosters = new Set(currentBoosters(vaccinations).map((v) => v.id));
  for (const v of vaccinations) {
    if (!Number.isNaN(time(v.date))) {
      events.push({ id: `vaccine-${v.id}`, date: calendarNoon(v.date), allDay: true, title: v.name, detail: v.vetName ?? undefined, status: 'done', kind: 'vaccine' });
    }
    if (boosters.has(v.id) && v.nextDueDate && !Number.isNaN(time(v.nextDueDate))) {
      const date = calendarNoon(v.nextDueDate);
      events.push({ id: `vaccine-due-${v.id}`, date, allDay: true, title: v.name, status: statusOf(date, true), kind: 'vaccineDue' });
    }
  }
  for (const m of measurements) {
    if (Number.isNaN(time(m.measuredAt))) continue;
    const figures = [typeof m.weightKg === 'number' ? weight(m.weightKg) : null, full && typeof m.heightCm === 'number' ? height(m.heightCm) : null].filter(Boolean);
    if (!figures.length) continue;
    events.push({ id: `weighing-${m.id}`, date: calendarNoon(m.measuredAt), allDay: true, title: figures.join(' · '), detail: m.notes ?? undefined, status: 'done', kind: 'weighing' });
  }
  for (const r of healthRecords) {
    if (Number.isNaN(time(r.date))) continue;
    events.push({ id: `health-${r.id}`, date: calendarNoon(r.date), allDay: true, title: r.title, status: 'done', kind: 'health' });
  }
  for (const b of breeding) {
    if (Number.isNaN(time(b.date))) continue;
    events.push({ id: `breeding-${b.id}`, date: calendarNoon(b.date), allDay: true, title: breedingLabel(b.eventType), detail: b.partnerName ?? undefined, status: 'done', kind: 'breeding' });
  }
  for (const m of medications) {
    if (!m.active && !full) continue;
    if (!Number.isNaN(time(m.startDate))) {
      const date = calendarNoon(m.startDate);
      const started = daysFrom(new Date(date), now) <= 0;
      const detail = [m.dose, m.unit].filter(Boolean).join(' ') || undefined;
      events.push({ id: `treatment-start-${m.id}`, date, allDay: true, title: m.name, detail, status: started ? 'done' : 'planned', kind: 'treatmentStart' });
    }
    if (m.endDate && !Number.isNaN(time(m.endDate))) {
      const date = calendarNoon(m.endDate);
      const days = daysFrom(new Date(date), now);
      events.push({ id: `treatment-end-${m.id}`, date, allDay: true, title: m.name, status: days > 0 ? 'planned' : days === 0 ? 'due' : 'done', kind: 'treatmentEnd' });
    }
  }

  const byDate = (a: SheetEvent, b: SheetEvent) => time(a.date) - time(b.date) || a.id.localeCompare(b.id);
  const ahead = events.filter((e) => e.status === 'planned' || e.status === 'due' || e.status === 'overdue').sort(byDate);
  const behind = events.filter((e) => e.status === 'done' || e.status === 'skipped').sort(byDate);
  return full ? events.sort((a, b) => byDate(b, a)) : [...behind.slice(-3), ...ahead.slice(0, 5)].sort(byDate);
}
