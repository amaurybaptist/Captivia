import type { HabitatSpecies } from './types';

/** Familles d'installations, indépendantes du classement taxonomique. */
export const SPECIES_CATEGORIES = ['terrarium', 'aquarium', 'cage', 'aviary', 'other'] as const;
export type SpeciesCategory = (typeof SPECIES_CATEGORIES)[number];
export type CategoryFilter = SpeciesCategory | 'all';
export type SpeciesSection = 'groundDry' | 'groundHumid' | 'terrestrial' | 'arboreal' | 'burrowing' | 'freshwater' | 'marine' | 'cage' | 'cageBurrowing' | 'aviary' | 'paludarium' | 'enclosure' | 'pond';

type SpeciesLayout = Pick<HabitatSpecies, 'layout' | 'group' | 'air'>;

/** Les catégories suivent le modèle d'habitat réellement disponible, jamais l'espèce seule.
 * Seul le hamster et les autres mammifères fouisseurs rejoignent les cages. */
export function speciesCategory(species: SpeciesLayout): SpeciesCategory {
  switch (species.layout) {
    case 'freshwater': case 'marine': return 'aquarium';
    case 'burrowing': return species.group === 'mammal' ? 'cage' : 'terrarium';
    case 'terrestrial': case 'arboreal': return 'terrarium';
    case 'cage': return 'cage';
    case 'aviary': return 'aviary';
    case 'paludarium': case 'enclosure': case 'pond': return 'other';
  }
}

/** Au sol seulement : l'humidité publiée permet de distinguer les modèles secs ou humides.
 * Une plage inconnue ou intermédiaire reste au sol, sans inventer d'information climatique. */
export function speciesSection(species: SpeciesLayout): SpeciesSection {
  if (species.layout === 'burrowing' && species.group === 'mammal') return 'cageBurrowing';
  if (species.layout === 'terrestrial') {
    const max = species.air?.humidityMax;
    const min = species.air?.humidityMin;
    if (max != null && max <= 50) return 'groundDry';
    if (min != null && min >= 60) return 'groundHumid';
  }
  return species.layout;
}

export const SPECIES_SECTIONS: Record<SpeciesCategory, readonly SpeciesSection[]> = {
  terrarium: ['groundDry', 'groundHumid', 'terrestrial', 'arboreal', 'burrowing'],
  aquarium: ['freshwater', 'marine'],
  cage: ['cage', 'cageBurrowing'],
  aviary: ['aviary'],
  other: ['paludarium', 'enclosure', 'pond'],
};


export const categoryLabelKey = (category: CategoryFilter) => ({
  all: 'species.categories.all', terrarium: 'items.terrarium.name', aquarium: 'items.tank.name',
  cage: 'layouts.cage', aviary: 'layouts.aviary', other: 'species.categories.other',
} as const)[category];

export function sectionLabelKey(section: SpeciesSection) {
  switch (section) {
    case 'terrestrial': case 'freshwater': case 'marine': case 'cage': case 'aviary': case 'enclosure': case 'pond':
      return `layouts.${section}` as const;
    case 'groundDry': return 'species.sections.groundDry';
    case 'groundHumid': return 'species.sections.groundHumid';
    case 'arboreal': return 'species.sections.arboreal';
    case 'burrowing': return 'species.sections.burrowing';
    case 'cageBurrowing': return 'species.sections.cageBurrowing';
    case 'paludarium': return 'species.sections.paludarium';
  }
}
