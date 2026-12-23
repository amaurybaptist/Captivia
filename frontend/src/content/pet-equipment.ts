import type { Aisle } from '@/lib/shop/shops';
import type { ShopTerm } from '@/lib/shop/terms';

/**
 * Matériel des animaux domestiques que l'atelier d'habitat ne connaît pas. Chaque ligne est demandée
 * par la page citée : la phrase d'origine se lit dans `docs/EQUIPMENT.md`. Une ligne sans
 * source ne s'ajoute pas ici.
 */
export interface PetItem {
  /** Clé de `species.equipmentItems`. */
  key: string;
  term: ShopTerm;
}

export interface PetEquipment {
  /** Espèce (« Oryctolagus cuniculus ») ou genre (« Phodopus ») ; races et sous-espèces suivent. */
  taxa: readonly string[];
  /** Rayon des magasins proposés. */
  aisle: Aisle;
  source: string;
  items: readonly PetItem[];
}

const RSPCA = 'https://www.rspca.org.uk/adviceandwelfare/pets';

export const PET_EQUIPMENT: readonly PetEquipment[] = [
  {
    taxa: ['Oryctolagus cuniculus'],
    aisle: 'mammals',
    source: `${RSPCA}/rabbits/environment`,
    items: [
      { key: 'exerciseRun', term: 'run:rabbit' },
      { key: 'shelter', term: 'hide:rabbit' },
      { key: 'hay', term: 'hay:rabbit' },
      { key: 'hayRack', term: 'hayrack:rabbit' },
      { key: 'litterTray', term: 'litter:rabbit' },
      { key: 'dustFreeBedding', term: 'bedding:rabbit' },
      { key: 'chewToys', term: 'toy:rabbit' },
      { key: 'tunnels', term: 'tunnel:rabbit' },
    ],
  },
  {
    taxa: ['Cavia porcellus'],
    aisle: 'mammals',
    source: `${RSPCA}/rodents/guineapigs/environment`,
    items: [
      { key: 'exerciseRun', term: 'run:guineapig' },
      { key: 'hides', term: 'hide:guineapig' },
      { key: 'hay', term: 'hay:guineapig' },
      { key: 'dustFreeBedding', term: 'bedding:guineapig' },
      { key: 'chewToys', term: 'toy:guineapig' },
      { key: 'tunnels', term: 'tunnel:guineapig' },
    ],
  },
  {
    taxa: ['Rattus norvegicus'],
    aisle: 'mammals',
    source: `${RSPCA}/rodents/rats/environment`,
    items: [
      { key: 'largeCage', term: 'cage:rat' },
      { key: 'hides', term: 'hide:rat' },
      { key: 'dustFreeBedding', term: 'paper_bedding' },
      { key: 'nestMaterial', term: 'nest_material' },
      { key: 'hammock', term: 'hammock:rat' },
      { key: 'tunnels', term: 'tunnel:rat' },
    ],
  },
  {
    taxa: ['Phodopus', 'Cricetulus griseus'],
    aisle: 'mammals',
    source: `${RSPCA}/rodents/hamsters/environment`,
    items: [
      { key: 'largeCage', term: 'cage:hamster' },
      { key: 'deepBedding', term: 'bedding:hamster' },
      { key: 'nestMaterial', term: 'nest_material' },
      { key: 'nestBox', term: 'nestbox:hamster' },
      { key: 'hides', term: 'hide:hamster' },
    ],
  },
  {
    taxa: ['Meriones unguiculatus'],
    aisle: 'mammals',
    source: `${RSPCA}/rodents/gerbils/environment`,
    items: [
      { key: 'gerbilarium', term: 'gerbilarium' },
      { key: 'deepBedding', term: 'bedding:gerbil' },
      { key: 'nestBox', term: 'nestbox:gerbil' },
      { key: 'hides', term: 'hide:gerbil' },
      { key: 'solidWheel', term: 'wheel:gerbil' },
      { key: 'chewToys', term: 'toy:gerbil' },
    ],
  },
  {
    taxa: ['Octodon degus'],
    aisle: 'mammals',
    source: `${RSPCA}/rodents/degus/environment`,
    items: [
      { key: 'largeCage', term: 'cage:degu' },
      { key: 'branches', term: 'rodent_branches' },
      { key: 'wheel', term: 'wheel:degu' },
      { key: 'tunnels', term: 'tunnel:degu' },
      { key: 'dustBath', term: 'dust_bath' },
      { key: 'deepBedding', term: 'bedding:degu' },
      { key: 'nestBox', term: 'nestbox:degu' },
      { key: 'hay', term: 'hay:degu' },
    ],
  },
  {
    taxa: ['Chinchilla lanigera'],
    aisle: 'mammals',
    source: 'https://www.msdvetmanual.com/all-other-pets/chinchillas/providing-a-home-for-a-chinchilla',
    items: [
      { key: 'largeCage', term: 'cage:chinchilla' },
      { key: 'paperBedding', term: 'paper_bedding' },
      { key: 'hides', term: 'hide:chinchilla' },
      { key: 'dustBath', term: 'dust_bath' },
      { key: 'solidWheel', term: 'wheel:chinchilla' },
      { key: 'chewToys', term: 'toy:chinchilla' },
    ],
  },
  {
    taxa: ['Mustela putorius furo', 'Mustela furo'],
    aisle: 'mammals',
    source: `${RSPCA}/ferrets/environment`,
    items: [
      { key: 'hammock', term: 'hammock:ferret' },
      { key: 'dustFreeBedding', term: 'bedding:ferret' },
      { key: 'litterTray', term: 'litter:ferret' },
      { key: 'tunnels', term: 'tunnel:ferret' },
      { key: 'toys', term: 'ferret_toys' },
      { key: 'bowls', term: 'bowl:ferret' },
    ],
  },
  {
    taxa: ['Gallus gallus domesticus', 'Gallus domesticus'],
    aisle: 'birds',
    source: `${RSPCA}/chickens`,
    items: [
      { key: 'coop', term: 'coop' },
      { key: 'perches', term: 'hen_perch' },
      { key: 'nestBoxes', term: 'hen_nest' },
      { key: 'coopBedding', term: 'hen_bedding' },
      { key: 'drinker', term: 'hen_drinker' },
      { key: 'feeder', term: 'hen_feeder' },
      { key: 'weldedMesh', term: 'hen_fence' },
    ],
  },
  {
    taxa: [
      'Melopsittacus', 'Nymphicus', 'Agapornis', 'Forpus', 'Neophema', 'Psittacula', 'Pyrrhura', 'Myiopsitta', 'Poicephalus', 'Pionus',
      'Psittacus', 'Amazona', 'Ara', 'Eclectus', 'Cacatua', 'Eolophus', 'Serinus canaria', 'Taeniopygia', 'Lonchura', 'Erythrura', 'Chloebia',
    ],
    aisle: 'birds',
    source: 'https://www.msdvetmanual.com/bird-owners/selecting-and-providing-a-home-for-a-pet-bird/providing-a-home-for-a-pet-bird',
    items: [
      { key: 'birdCage', term: 'bird_cage' },
      { key: 'perches', term: 'perches' },
      { key: 'birdToys', term: 'bird_toys' },
    ],
  },
  {
    taxa: ['Testudo hermanni', 'Testudo graeca', 'Testudo horsfieldii', 'Agrionemys horsfieldii', 'Testudo marginata'],
    aisle: 'terrarium',
    source: 'https://rvc.ac.uk/Media/Default/Beaumont%20Sainsbury%20Animal%20Hospital/EXOTICS/Animal%20Care%20Factsheets/Mediterranean%20tortoise%20care%202024%20jh.pdf',
    items: [
      { key: 'tortoiseTable', term: 'tortoise_table' },
      { key: 'baskingLamp', term: 'heat_lamp' },
      { key: 'uvb', term: 'uvb' },
      { key: 'thermostat', term: 'thermostat' },
      { key: 'thermometer', term: 'terrarium_thermometer' },
      { key: 'hides', term: 'terrarium_hide' },
      { key: 'substrate', term: 'terrarium_substrate' },
      { key: 'waterTray', term: 'terrarium_dish' },
    ],
  },
];

/** Liste d'un animal domestique, d'après son nom scientifique ; `undefined` si aucune source ne le couvre. */
export function petEquipment(scientificName: string | null | undefined): PetEquipment | undefined {
  const name = (scientificName ?? '').trim().toLowerCase();
  if (!name) return undefined;
  return PET_EQUIPMENT.find(({ taxa }) => taxa.some((taxon) => name === taxon.toLowerCase() || name.startsWith(`${taxon.toLowerCase()} `)));
}
