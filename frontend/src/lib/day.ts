/**
 * La journée des animaux : avancement du jour, points à surveiller de tous les animaux, conseils
 * de saison. Fonctions pures ; les jours sont ceux du compte (voir lib/zoned-time.ts).
 */
import { isWildSpecies } from '@/content/wild-species';
import { byTime, type AgendaItem, type AgendaOverview, type OverviewAnimal } from './agenda';
import { formatRange } from './units';
import { latinName, WEIGHING_OLD_DAYS, WEIGHING_STALE_DAYS, VACCINE_SOON_DAYS, type SpeciesHealthSheet, type SpeciesSheet, type SpeciesTip } from './today';
import { daysBetween } from './zoned-time';
import type { CareStatus } from '@/components/ui/CareTimeline';

export interface DayProgress {
  total: number;
  /** Faits, ignorés ou annulés : plus rien à décider. */
  settled: number;
  left: number;
  /** La journée avait des soins, et il n'en reste aucun. */
  complete: boolean;
}

export function dayProgress(items: AgendaItem[]): DayProgress {
  const total = items.length;
  const left = items.filter(({ status }) => status === 'pending').length;
  return { total, settled: total - left, left, complete: total > 0 && left === 0 };
}

export interface CareGroup {
  animalId: string | null;
  animalName?: string;
  items: AgendaItem[];
}

/**
 * Soins du jour rangés par animal. `lead` : le soin mis en avant, le premier en retard, sinon le
 * premier à venir (un soin sans heure passe après). Son animal ouvre la liste ; ceux dont tout est
 * fait la ferment.
 */
export function careGroups(items: AgendaItem[]): { lead: AgendaItem | null; groups: CareGroup[] } {
  const urgency = (item: AgendaItem) => (item.status !== 'pending' ? 3 : item.snoozedUntil ? 2 : item.late ? 0 : 1);
  const sorted = [...items].sort((a, b) => urgency(a) - urgency(b) || Number(a.allDay) - Number(b.allDay) || byTime(a, b));
  const groups = new Map<string | null, CareGroup>();
  for (const item of sorted) {
    const animalId = item.animalId ?? null;
    const group = groups.get(animalId) ?? { animalId, animalName: item.animalName ?? undefined, items: [] };
    group.items.push(item);
    groups.set(animalId, group);
  }
  const lead = sorted[0]?.status === 'pending' ? sorted[0] : null;
  return { lead, groups: [...groups.values()] };
}

/** Statut d'un soin dans une frise. `late` vient du serveur. */
export function careStatus(item: AgendaItem, today: string): CareStatus {
  if (item.status === 'done') return 'done';
  if (item.status !== 'pending') return 'skipped';
  if (item.late) return 'overdue';
  return item.day > today ? 'planned' : 'due';
}

export interface WatchedAnimal {
  id: string;
  name: string;
  /** Dernière pesée. */
  lastKg?: number;
  /** Jours depuis la dernière pesée ; absent : jamais pesé. */
  days?: number;
}

export type WatchPoint =
  | {
      kind: 'vaccineOverdue' | 'vaccineSoon';
      animal: WatchedAnimal;
      vaccine: { id: string; name: string };
      day: string;
      /** Jours avant (positif) ou depuis (négatif) l'échéance. */
      days: number;
    }
  | {
      kind: 'weighing';
      /** Une pesée a plus de trois mois : à faire ; sinon, simple repère. */
      old: boolean;
      animals: WatchedAnimal[];
    };

/** Du plus récent au plus ancien, celles qui portent un poids. */
export function lastWeight(animal: OverviewAnimal): { weightKg: number; day: string } | null {
  let best: { weightKg: number; day: string } | null = null;
  for (const { weightKg, measuredAt } of animal.measurements) {
    const day = measuredAt.slice(0, 10);
    if (typeof weightKg === 'number' && (!best || day > best.day)) best = { weightKg, day };
  }
  return best;
}

/**
 * Ce qui mérite un geste, tous animaux confondus : rappels de vaccin dépassés puis proches (un
 * rappel éteint par la personne ne revient pas), et une seule ligne pour toutes les pesées. Un
 * rendez-vous déjà pris fait taire le rappel de vaccin proche. L'échéance du jour est dans la
 * journée, elle n'est pas répétée ici.
 */
export function watchPoints({ animals, today }: Pick<AgendaOverview, 'animals' | 'today'>): WatchPoint[] {
  const vaccines: Extract<WatchPoint, { kind: 'vaccineOverdue' | 'vaccineSoon' }>[] = [];
  const unweighed: WatchedAnimal[] = [];
  for (const { id, name, vaccinations, nextAppointment, ...rest } of animals) {
    for (const vaccine of vaccinations) {
      if (!vaccine.nextDueDate || vaccine.reminderSettled) continue;
      const day = vaccine.nextDueDate.slice(0, 10);
      const days = daysBetween(today, day);
      if (days === 0 || days > VACCINE_SOON_DAYS || (days > 0 && nextAppointment)) continue;
      vaccines.push({
        kind: days < 0 ? 'vaccineOverdue' : 'vaccineSoon',
        animal: { id, name },
        vaccine: { id: vaccine.id, name: vaccine.name },
        day,
        days,
      });
    }
    const last = lastWeight({ id, name, vaccinations, nextAppointment, ...rest });
    const since = last ? daysBetween(last.day, today) : undefined;
    if (since === undefined || since > WEIGHING_STALE_DAYS) unweighed.push({ id, name, lastKg: last?.weightKg, days: since });
  }
  vaccines.sort((a, b) => a.days - b.days);
  if (unweighed.length === 0) return vaccines;
  unweighed.sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity) || a.name.localeCompare(b.name));
  return [...vaccines, { kind: 'weighing', old: unweighed.some(({ days }) => (days ?? 0) > WEIGHING_OLD_DAYS), animals: unweighed }];
}

/** Au-delà, l'API refuse de noter le rappel (90 jours). */
const DISMISS_MAX_DAYS = 90;

/** Le rappel de vaccin d'un point à surveiller, sous la forme d'un soin de l'agenda. */
export function vaccineItem({ animal, vaccine, day }: Extract<WatchPoint, { kind: 'vaccineOverdue' | 'vaccineSoon' }>): AgendaItem {
  const date = `${day}T00:00:00.000Z`;
  return {
    id: `vaccination:${vaccine.id}:${date}`,
    type: 'vaccination',
    sourceId: vaccine.id,
    date,
    day,
    allDay: true,
    animalId: animal.id,
    animalName: animal.name,
    title: vaccine.name,
    detail: null,
    status: 'pending',
  };
}

export function canDismissReminder(item: AgendaItem, today: string): boolean {
  return daysBetween(item.day, today) <= DISMISS_MAX_DAYS;
}

/**
 * Conseils tirés de la fiche espèce : la prévention de chaque affection décrite, puis les repères
 * d'ambiance. Un texte resté en français n'est pas glissé dans une app en allemand. Vide s'il n'y a
 * rien de sourcé.
 */
export function speciesTips(species: SpeciesSheet | null | undefined, health: SpeciesHealthSheet | null | undefined, locale: string): SpeciesTip[] {
  if (isWildSpecies(latinName(species))) return [];
  const readable = (health?.editorial?.contentLocale ?? 'fr') === locale;
  const tips: SpeciesTip[] = (readable ? (health?.editorial?.diseases ?? []) : []).flatMap(({ name, prevention }) =>
    prevention?.trim() ? [{ kind: 'prevention' as const, topic: name, text: prevention.trim() }] : [],
  );
  const habitat = species?.habitat;
  const temperature = formatRange(locale, habitat?.tempMin, habitat?.tempMax, '°C') ?? undefined;
  const humidity = formatRange(locale, habitat?.humidityMin, habitat?.humidityMax, '%') ?? undefined;
  if (temperature || humidity) tips.push({ kind: 'habitat', temperature, humidity });
  return tips;
}

/** Un élément par jour, à tour de rôle : `null` si la liste est vide. */
export function pickOfTheDay<T>(list: readonly T[], today: string, turn = 1): T | null {
  if (list.length === 0) return null;
  const index = Math.floor(daysBetween('2024-01-01', today) / turn);
  return list[((index % list.length) + list.length) % list.length];
}
