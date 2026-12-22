/** Fiches publiées par `scripts/build-dangers-data.mjs` à partir de docs/DANGERS-SOURCES.json. */
import emergency from '@/content/dangers/emergency.json';
import dangers from '@/content/dangers/items.json';
import type { DangerGroup } from './groups';

export type DangerLocale = 'fr' | 'en' | 'es' | 'de' | 'it' | 'pt';
export const DANGER_LOCALES: readonly DangerLocale[] = ['fr', 'en', 'es', 'de', 'it', 'pt'];

/** Du plus grave au moins grave. */
export const DANGER_LEVELS = ['dangerous', 'caution', 'safe_small', 'safe'] as const;
export type DangerLevel = (typeof DANGER_LEVELS)[number];
/** Niveau montré : `unknown` = rien de sourcé pour ce groupe, ce qui n'est jamais présenté comme sans danger. */
export type ShownLevel = DangerLevel | 'unknown';

export const DANGER_KINDS = ['food', 'plant', 'medicine', 'household', 'other'] as const;
export type DangerKind = (typeof DANGER_KINDS)[number];

export interface DangerItem {
  id: string;
  kinds: DangerKind[];
  latin?: string;
  names: Record<DangerLocale, string>;
  aliases: Record<DangerLocale, string[]>;
  /** Groupe → niveau et position de la source dans `DANGER_SOURCES`. */
  levels: Partial<Record<DangerGroup, [DangerLevel, number]>>;
  signs: string[];
  signsSources: number[];
  delaySource?: number;
}

export interface OpeningSlot {
  /** 1 = lundi … 7 = dimanche. */
  days: number[];
  from: string;
  to: string;
}

export interface EmergencyService {
  id: string;
  name: string;
  dial: string;
  display: string;
  hours: 'daily0830' | 'weekdays8to16' | 'always' | 'unknown';
  open: 'always' | OpeningSlot[] | null;
  cost: 'free' | 'consultation_fee' | 'unknown';
  animalsOnly: boolean;
  vetFirst: boolean;
  url: string;
}

export interface EmergencyCountry {
  country: string;
  timeZone?: string;
  services: EmergencyService[];
  vetUrl: string;
  vetPhone?: { name: string; dial: string; display: string };
}

export const DANGER_SOURCES: readonly string[] = dangers.sources;
export const DANGER_ITEMS = dangers.items as unknown as readonly DangerItem[];
export const EMERGENCY = emergency as unknown as readonly EmergencyCountry[];

export function dangerLocale(locale: string): DangerLocale {
  return (DANGER_LOCALES as readonly string[]).includes(locale) ? (locale as DangerLocale) : 'fr';
}

/** Niveau d'une fiche pour un groupe ; sans groupe, le plus grave de tous. */
export function levelFor(item: DangerItem, group: DangerGroup | null): ShownLevel {
  if (group) return item.levels[group]?.[0] ?? 'unknown';
  return DANGER_LEVELS.find((level) => Object.values(item.levels).some((entry) => entry?.[0] === level)) ?? 'unknown';
}

/** Groupes concernés par chaque niveau, du plus grave au moins grave. */
export function groupsByLevel(item: DangerItem, except?: DangerGroup | null): { level: DangerLevel; groups: DangerGroup[] }[] {
  return DANGER_LEVELS.map((level) => ({
    level,
    groups: (Object.keys(item.levels) as DangerGroup[]).filter((g) => g !== except && item.levels[g]?.[0] === level),
  })).filter((entry) => entry.groups.length > 0);
}

/** Domaine lisible d'une source (« rspca.org.uk »). */
export function sourceName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
