/** Matériel de base : chiens/chats sourcés et habitat propre à chaque autre espèce. */
import type { Prisma } from '@prisma/client';

export interface EquipmentContext {
  speciesId: number;
  scientificName: string;
  category: string;
  habitats: {
    habitatType: string | null;
    sources: Prisma.JsonValue | null;
  }[];
}

export interface EquipmentItem {
  id: string;
  speciesId: number | null;
  category: string;
  label: string;
  labelKey?: string;
  size: string | null;
}

export const DOG_EQUIPMENT_SOURCE =
  'https://www.gov.uk/government/publications/code-of-practice-for-the-welfare-of-dogs';
export const CAT_EQUIPMENT_SOURCE =
  'https://www.gov.uk/government/publications/code-of-practice-for-the-welfare-of-cats';

/** Libellé générique d'une catégorie : traduit par le site (`labelKey`), en français pour les autres clients. */
export const EQUIPMENT_LABELS: Readonly<
  Record<string, { label: string; labelKey: string }>
> = {
  terrarium: { label: 'Terrarium adapté à l’espèce', labelKey: 'terrarium' },
  vivarium: { label: 'Vivarium adapté à l’espèce', labelKey: 'vivarium' },
  aquarium: { label: 'Aquarium adapté à l’espèce', labelKey: 'aquarium' },
  aquaterrarium: {
    label: 'Aquaterrarium adapté à l’espèce',
    labelKey: 'aquaterrarium',
  },
  cage: { label: 'Cage adaptée à l’espèce', labelKey: 'cage' },
  voliere: { label: 'Volière adaptée à l’espèce', labelKey: 'aviary' },
  enclos: { label: 'Enclos adapté à l’espèce', labelKey: 'enclosure' },
  bassin: { label: 'Bassin adapté à l’espèce', labelKey: 'pond' },
  chauffage: {
    label: 'Chauffage réglé par un thermostat',
    labelKey: 'heating',
  },
  uvb: { label: 'Éclairage UVB', labelKey: 'uvb' },
  substrat: { label: 'Substrat pour le sol', labelKey: 'substrate' },
  cachette: { label: 'Cachettes', labelKey: 'hides' },
  gamelle: { label: 'Gamelle d’eau', labelKey: 'waterBowl' },
  branche: { label: 'Branches pour grimper', labelKey: 'branches' },
  filtration: { label: 'Filtre', labelKey: 'filter' },
  plateforme: {
    label: 'Plateforme pour sortir de l’eau',
    labelKey: 'baskingPlatform',
  },
  thermostat: { label: 'Thermostat', labelKey: 'thermostat' },
  thermometre: {
    label: 'Thermomètre et hygromètre',
    labelKey: 'thermometer',
  },
};

/** Logements : une fiche qui en cite un ne reçoit pas celui déduit de son habitat. */
export const HOUSING: readonly string[] = [
  'cage',
  'terrarium',
  'vivarium',
  'aquarium',
  'aquaterrarium',
  'voliere',
  'enclos',
  'bassin',
];

/** Les races ont le même nom scientifique que leur espèce ; aucun test sur « chat »/« chien » dans le nom commun. */
export function domesticGroup(scientificName: string): 'dog' | 'cat' | null {
  const name = scientificName.toLowerCase().trim();
  if (['canis familiaris', 'canis lupus familiaris'].includes(name))
    return 'dog';
  if (name === 'felis catus') return 'cat';
  return null;
}

export function equipmentDefaults(species: EquipmentContext): {
  recommendations: EquipmentItem[];
  sources: Prisma.JsonValue[];
} {
  const recommendations: EquipmentItem[] = [];
  const sources: Prisma.JsonValue[] = [];
  const add = (category: string, label: string, labelKey?: string) =>
    recommendations.push({
      id: `habitat-${species.speciesId}-${category}`,
      speciesId: species.speciesId,
      category,
      label,
      ...(labelKey ? { labelKey } : {}),
      size: null,
    });
  const group = domesticGroup(species.scientificName);
  if (group) {
    add('couchage', 'Panier ou coussin adapté à la taille', 'bed');
    add('gamelle', 'Gamelles pour la nourriture et l’eau', 'bowls');
    if (group === 'dog') add('jouet', 'Jouets adaptés au chien', 'dogToys');
    else {
      add('litiere', 'Bac à litière', 'litterTray');
      add('griffoir', 'Griffoir stable', 'scratchingPost');
    }
    sources.push(group === 'dog' ? DOG_EQUIPMENT_SOURCE : CAT_EQUIPMENT_SOURCE);
    return { recommendations, sources };
  }

  // Sans habitat documenté, aucun équipement d'une autre espèce n'est proposé.
  const habitat = species.habitats[0];
  if (!habitat) return { recommendations, sources };
  const type = habitat.habitatType
    ? habitat.habitatType
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    : null;
  // L'habitat seul : aménagements et éclairage de la fiche sont des phrases, lues dans « Habitat ».
  if (type && HOUSING.includes(type)) {
    add(type, EQUIPMENT_LABELS[type].label, EQUIPMENT_LABELS[type].labelKey);
  }
  if (Array.isArray(habitat.sources)) {
    sources.push(
      ...habitat.sources.filter(
        (source) =>
          typeof source === 'string' ||
          (source !== null &&
            typeof source === 'object' &&
            !Array.isArray(source) &&
            typeof source.url === 'string'),
      ),
    );
  }
  return { recommendations, sources };
}
