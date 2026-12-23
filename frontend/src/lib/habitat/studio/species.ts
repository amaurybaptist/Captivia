/** Espèces et règles de l'atelier, produites par `scripts/build-habitat-data.mjs` (sources : docs/HABITAT-SOURCES.json). */
import rules from '@/content/habitat/rules.json';
import species from '@/content/habitat/species.json';
import type { RuleSet } from './sizing';
import type { HabitatSpecies } from './types';

export const HABITAT_SPECIES = species as unknown as HabitatSpecies[];
export const HABITAT_RULES = rules as unknown as RuleSet;
export const HABITAT_SPECIES_IDS: ReadonlySet<string> = new Set(HABITAT_SPECIES.map((s) => s.id));

export const getHabitatSpecies = (id: string | null | undefined) => HABITAT_SPECIES.find((s) => s.id === id);

/** Nom courant dans la langue de l'écran ; à défaut anglais, puis nom scientifique. */
export const habitatSpeciesName = (s: HabitatSpecies, locale: string) => s.names[locale] ?? s.names.en ?? s.scientificName;
