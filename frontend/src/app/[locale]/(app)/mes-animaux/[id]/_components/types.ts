// Types partagés par la page détail animal et ses composants.
import type { EquipmentData, HealthData, LegislationData, SpeciesData } from '../../../species/[id]/_components/types';

export interface RoutineSchedule {
  time?: string;
  recurrence?: string;
  date?: string;
  weekDay?: number;
  dayOfMonth?: number;
  intervalHours?: number;
}

export interface HistoryEntry {
  id: string;
  type: string;
  doneAt: string;
  note?: string | null;
}

// Repères de l'espèce : les mêmes données que la fiche espèce, affichées par les mêmes composants.
export type SpeciesHealthData = HealthData;
export type SpeciesLegislationData = LegislationData;
export type SpeciesEquipmentData = EquipmentData;

/** Produit pour chien ou chat répertorié par Open Pet Food Facts. */
export interface SpeciesFoodProduct {
  code?: string;
  product_name?: string;
  name?: string;
  brands?: string;
  quantity?: string;
}

export interface Routine {
  id: string;
  name?: string;
  type: string;
  frequency: string;
  schedule: RoutineSchedule;
  active: boolean;
}

export interface HealthRecord {
  id: string;
  type: string;
  title: string;
  date: string;
  notes?: string | null;
  details?: Record<string, unknown> | null;
  createdAt: string;
}

export type Species = SpeciesData & { key: number; vernacularName?: string };
