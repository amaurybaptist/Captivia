import type { CareType } from '../common/care-engine';

export type AgendaItemType = CareType;
export type AgendaItemStatus = 'pending' | 'done' | 'skipped' | 'cancelled';

export interface AgendaItem {
  /** Identifiant stable d'une occurrence : `<type>:<sourceId>:<date ISO>`. */
  id: string;
  /** Instant ISO 8601 (UTC). Pour un élément `allDay`, minuit UTC du jour concerné. */
  date: string;
  /**
   * Jour `YYYY-MM-DD` LOCAL (fuseau `User.timezone`) de l'instant `date` ; pour un élément
   * `allDay`, la date calendaire de l'échéance.
   */
  day: string;
  /** Vrai pour une échéance sans heure (rappel de vaccin). */
  allDay: boolean;
  type: AgendaItemType;
  /**
   * Nature du soin dans son type : type de routine (`nourrissage`…) ou de traitement (`treatment`,
   * `dewormer`, `antiparasitic`, `supplement`).
   */
  kind: string | null;
  /** `null` pour un rappel personnel, qui ne concerne aucun animal en particulier. */
  animalId: string | null;
  animalName: string | null;
  title: string;
  /** Précision facultative (notes du médicament, motif / lieu du RDV…). */
  detail: string | null;
  status: AgendaItemStatus;
  /**
   * À faire, heure passée depuis plus d'une heure (ou jour passé). Faux pour un soin modifié après
   * son heure et jamais annoncé.
   */
  late: boolean;
  /** Id de la routine / du médicament / de la vaccination / du RDV / du sujet d'origine. */
  sourceId: string;
  /** Événement de rappel, s'il existe déjà (`/users/me/notification-events/:id`). */
  eventId: string | null;
  /** Rappel reporté jusqu'à cet instant (ISO 8601). */
  snoozedUntil: string | null;
  /** Soin coché par la personne qui garde l'animal : nom du lien de garde et instant du geste. */
  sitter?: { label: string; at: string };
}

/** Un rappel à donner, tel que le serveur l'enverrait : l'app programme cette liste en local. */
export interface AgendaReminder {
  /** `<type>:<sourceId>:<instant prévu>` : stable, même si le rappel est reporté. */
  id: string;
  /** Instant où le rappel doit sonner (report et heures calmes compris). */
  at: string;
  type: AgendaItemType;
  sourceId: string;
  /** Instant du soin annoncé (un rendez-vous est rappelé plusieurs jours avant). */
  occurrenceAt: string;
  animalId: string | null;
  animalName: string | null;
  /** Intitulé dans la langue du compte, identique à celui du push et de l'e-mail. */
  title: string;
}

export interface AgendaResult {
  from: string;
  to: string;
  /** Jour local d'aujourd'hui et fuseau du compte : la seule horloge à utiliser à l'écran. */
  today: string;
  timeZone: string;
  items: AgendaItem[];
  /** Vrai si la liste a été tronquée à `MAX_AGENDA_ITEMS` (réduire la période). */
  truncated: boolean;
  /**
   * Instant (ISO 8601, horloge serveur) pris avant la lecture des sources : l'état des soins
   * renvoyé est au moins aussi récent. Repris par l'app native comme `localRemindersAsOf`.
   */
  generatedAt: string;
  /** `view=full` : soins des 7 derniers jours restés à faire, du plus récent au plus ancien. */
  missed?: AgendaItem[];
  /** `reminders=1` : rappels à venir de la période, triés par instant. */
  reminders?: AgendaReminder[];
}

export interface OverviewAnimal {
  id: string;
  name: string;
  /** Deux dernières pesées, la plus récente d'abord. */
  measurements: { id: string; weightKg: number; measuredAt: string }[];
  /** Traitements en cours ou à venir. */
  medications: {
    id: string;
    name: string;
    dose: string;
    unit: string | null;
    kind: string;
    frequency: string;
    intervalHours: number | null;
    intervalCount: number | null;
    times: string[];
    startDate: string;
    endDate: string | null;
    active: boolean;
  }[];
  /** Dernière injection de chaque vaccin. */
  vaccinations: {
    id: string;
    name: string;
    date: string;
    nextDueDate: string | null;
    /** Rappel de cette échéance déjà coché ou ignoré par la personne : ne plus la relancer. */
    reminderSettled: boolean;
  }[];
  /** Prochain rendez-vous prévu, sans limite de date. */
  nextAppointment: {
    id: string;
    vetName: string;
    reason: string | null;
    location: string | null;
    date: string;
    status: string;
  } | null;
}
