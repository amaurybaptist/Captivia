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

/** Espèces de rongeurs dont une source peut parler. */
export type Rodent = 'guinea_pig' | 'hamster' | 'gerbil' | 'rat' | 'mouse';

/** Ce qu'une source décrit, et pour quels animaux. `groups` vide : elle ne le précise pas. */
export interface SignStatement {
  groups: DangerGroup[];
  signs: string[];
  source: number;
}

export interface DangerItem {
  id: string;
  kinds: DangerKind[];
  latin?: string;
  names: Record<DangerLocale, string>;
  aliases: Record<DangerLocale, string[]>;
  /** Groupe → niveau et position de la source dans `DANGER_SOURCES`. */
  levels: Partial<Record<DangerGroup, [DangerLevel, number]>>;
  /** Groupes sur lesquels deux sources se contredisent, et la source opposée ; `null` : doute du relecteur, sans source. */
  disputed?: Partial<Record<DangerGroup, number | null>>;
  /** Espèces dont parle la source « rongeurs » ; absent : les rongeurs en général. */
  subjects?: Rodent[];
  /** Le niveau du lapin vient d'une règle générale, pas de cette plante. */
  rabbitRule?: true;
  signs: SignStatement[];
  delay?: { groups: DangerGroup[]; source: number; later?: number };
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
  /** Jours fériés où le centre suit l'horaire du week-end ; absent : inconnus. */
  holidays?: string[];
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

/** Du plus grave au plus rassurant : ne rien savoir passe après « prudence », avant tout niveau rassurant. */
export const SHOWN_LEVELS: readonly ShownLevel[] = ['dangerous', 'caution', 'unknown', 'safe_small', 'safe'];

export interface LevelGroups {
  level: ShownLevel;
  groups: DangerGroup[];
}

/**
 * Ce que disent les sources, niveau par niveau. `selection` : les animaux de la personne, chacun ayant
 * sa réponse, même s'il n'y en a pas ; vide, on montre tous les groupes sourcés.
 */
export function breakdown(item: DangerItem, selection: readonly DangerGroup[]): LevelGroups[] {
  const groups = selection.length > 0 ? selection : (Object.keys(item.levels) as DangerGroup[]);
  return SHOWN_LEVELS.map((level) => ({ level, groups: groups.filter((group) => levelFor(item, group) === level) })).filter((entry) => entry.groups.length > 0);
}

/** Niveau d'une fiche pour un groupe. */
export function levelFor(item: DangerItem, group: DangerGroup): ShownLevel {
  return item.levels[group]?.[0] ?? 'unknown';
}

/** Le niveau le plus grave de la sélection : celui qui classe la fiche. */
export function worstLevel(item: DangerItem, selection: readonly DangerGroup[]): ShownLevel {
  return breakdown(item, selection)[0].level;
}

export function isDisputed(item: DangerItem, group: DangerGroup): boolean {
  return item.disputed?.[group] !== undefined;
}

export interface SignsFor {
  /** `named` : décrits chez ces animaux ; `elsewhere` : chez d'autres que ceux choisis ; `unspecified` : la source ne dit pas chez qui. */
  about: 'named' | 'elsewhere' | 'unspecified';
  groups: DangerGroup[];
  signs: string[];
}

/** À qui s'applique ce qu'une source décrit, vu des animaux choisis (tous si la sélection est vide). */
export function aboutWhom(groups: readonly DangerGroup[], selection: readonly DangerGroup[]): Omit<SignsFor, 'signs'> {
  if (groups.length === 0) return { about: 'unspecified', groups: [] };
  const mine = selection.filter((group) => groups.includes(group));
  if (selection.length === 0) return { about: 'named', groups: [...groups] };
  return mine.length > 0 ? { about: 'named', groups: mine } : { about: 'elsewhere', groups: [...groups] };
}

/**
 * Signes d'une fiche, rangés par animal. Ceux d'une autre espèce ne se montrent que s'il manque ceux de
 * l'animal choisi, et toujours sous le nom de l'espèce chez qui ils sont décrits.
 */
export function signsFor(item: DangerItem, selection: readonly DangerGroup[]): SignsFor[] {
  const merged = new Map<string, SignsFor>();
  for (const { groups, signs } of item.signs) {
    const whom = aboutWhom(groups, selection);
    const key = `${whom.about}:${whom.groups.join()}`;
    const known = merged.get(key);
    merged.set(key, { ...whom, signs: [...new Set([...(known?.signs ?? []), ...signs])] });
  }
  const all = [...merged.values()];
  const covered = selection.length > 0 && selection.every((group) => all.some(({ about, groups }) => about === 'named' && groups.includes(group)));
  const order = ['named', 'unspecified', 'elsewhere'];
  return all.filter(({ about }) => !covered || about === 'named').sort((a, b) => order.indexOf(a.about) - order.indexOf(b.about));
}

export interface SettledDanger {
  item: DangerItem;
  level: DangerLevel;
  /** Signes que la source décrit chez ce groupe ; vide quand elle n'en décrit pas pour lui. */
  signs: string[];
  /** Page où lire le niveau et sa raison. */
  source: string;
}

/**
 * Réponses que l'on peut donner pour vraies à propos d'un groupe (jeu, quiz) : niveau sourcé pour lui,
 * sans source contraire, et propre à la fiche. Rien d'inconnu, de contesté, ni de tiré d'une règle générale ;
 * pour les rongeurs, seulement ce que la source dit de tous.
 */
export function settledDangers(group: DangerGroup): SettledDanger[] {
  return DANGER_ITEMS.flatMap((item) => {
    const level = item.levels[group];
    if (!level || isDisputed(item, group) || (group === 'rabbit' && item.rabbitRule) || (group === 'rodent' && item.subjects)) return [];
    return [{ item, level: level[0], signs: item.signs.filter(({ groups }) => groups.includes(group)).flatMap(({ signs }) => signs), source: DANGER_SOURCES[level[1]] }];
  });
}

/** Domaine lisible d'une source (« rspca.org.uk »). */
export function sourceName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
