/**
 * Données d'exemple des aperçus de l'accueil : Moka le chien, Pixel le gecko léopard et un banc de
 * néons. Tous les jours sont **relatifs** (« hier », « dans 6 jours ») : la page est produite au build
 * et l'aperçu reste juste quel que soit le jour où on la lit, sans rien calculer dans le navigateur.
 */
import type { CareStatus } from '@/components/ui';

export const SAMPLE_TIME_ZONE = 'UTC';

export const SAMPLE_DOG = 'Moka';
export const SAMPLE_GECKO = 'Pixel';
/** Au-delà de `WEIGHING_OLD_DAYS` (90 jours), l'app signale la pesée. */
export const GECKO_LAST_WEIGHING_MONTHS = -4;

type CareKey = 'deworm' | 'feed' | 'terrarium' | 'weigh' | 'water' | 'vet' | 'molt';
type KindKey = 'medication' | 'feeding' | 'cleaning' | 'weighing' | 'vet';

export interface SampleCare {
  id: string;
  /** Écart avec aujourd'hui, en jours. */
  day: number;
  /** Heure « HH:mm » ; absente : soin sur la journée. */
  time?: string;
  care: CareKey;
  kind: KindKey;
  status: CareStatus;
  /** Le soin porte une action « Marquer comme fait ». */
  actionable?: boolean;
}

/** Écran « Aujourd'hui » : un retard d'hier, puis la journée. */
export const TODAY_CARE: SampleCare[] = [
  { id: 't1', day: -1, care: 'terrarium', kind: 'cleaning', status: 'overdue' },
  { id: 't2', day: 0, time: '08:00', care: 'deworm', kind: 'medication', status: 'done' },
  { id: 't3', day: 0, time: '19:30', care: 'feed', kind: 'feeding', status: 'due', actionable: true },
];

/** Agenda : les jours suivants. */
export const UPCOMING_CARE: SampleCare[] = [
  { id: 'u1', day: 1, care: 'water', kind: 'cleaning', status: 'planned' },
  { id: 'u2', day: 1, time: '18:00', care: 'weigh', kind: 'weighing', status: 'planned' },
  { id: 'u3', day: 3, time: '09:00', care: 'molt', kind: 'cleaning', status: 'planned' },
  { id: 'u4', day: 6, time: '14:30', care: 'vet', kind: 'vet', status: 'planned' },
];

/** Pesées de Moka sur un an (kg), de la plus ancienne à la dernière. */
export const DOG_WEIGHTS = [28.6, 29.1, 28.9, 29.4, 29.8];
export const LAST_WEIGHING_DAYS = -12;
export const NEXT_VACCINE_DAYS = 6;

/** Fiche du gecko : sources que cite sa partie santé (`backend/prisma/enrichment/out/C002.json`). */
export const GECKO_SHEET_SOURCES = ['merckvetmanual.com', 'rspca.org.uk'];

/** Vaccins de Moka : ancienneté du dernier acte, en mois. */
export const DOG_VACCINES = [
  { key: 'vaccineCore', month: -12, status: 'dueSoon' },
  { key: 'vaccineRabies', month: -7, status: 'upToDate' },
] as const;

/** « hier », « demain », « dans 6 jours » dans la langue de la page. */
export function relative(locale: string, value: number, unit: 'day' | 'month', style: 'long' | 'short' = 'long'): string {
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style }).format(value, unit);
}
