import { normalizeScientificName } from './species-parent';

/**
 * Espèces animales exotiques envahissantes préoccupantes pour l'Union : annexe du règlement
 * d'exécution (UE) 2016/1141, version consolidée du 7 août 2025 (Office des publications de l'UE).
 * L'article 7 du règlement (UE) 1143/2014 en interdit la détention, l'élevage, le transport et la
 * vente ; l'article 31 laisse aux particuliers l'animal qu'ils avaient avant l'inscription.
 *
 * Noms de l'annexe, synonymes et note (16) compris. Une sous-espèce suit son espèce. À relire à
 * chaque mise à jour de la liste : https://eur-lex.europa.eu/eli/reg_impl/2016/1141
 */
export const EU_INVASIVE_LIST = {
  version: '2025-08-07',
  url: 'https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R1141-20250807',
} as const;

const LISTED_ANIMALS = new Set(
  [
    'Acridotheres cristatellus',
    'Acridotheres tristis',
    'Alopochen aegyptiacus',
    'Alopochen aegyptiaca',
    'Ameiurus melas',
    'Arthurdendyus triangulatus',
    'Asterias amurensis',
    'Axis axis',
    'Bipalium kewense',
    'Brachyponera chinensis',
    'Callosciurus erythraeus',
    'Callosciurus finlaysonii',
    'Cervus nippon',
    'Channa argus',
    'Cherax destructor',
    'Cipangopaludina chinensis',
    'Corvus splendens',
    'Eriocheir sinensis',
    'Faxonius immunis',
    'Faxonius limosus',
    'Faxonius rusticus',
    'Faxonius virilis',
    'Fundulus heteroclitus',
    'Gambusia affinis',
    'Gambusia holbrooki',
    'Herpestes javanicus',
    'Lampropeltis californiae',
    'Lampropeltis floridana',
    'Lampropeltis getula',
    'Lampropeltis holbrooki',
    'Lampropeltis meansi',
    'Lampropeltis nigra',
    'Lampropeltis nigrita',
    'Lampropeltis splendida',
    'Lepomis gibbosus',
    'Limnoperna fortunei',
    'Lithobates catesbeianus',
    'Rana catesbeiana',
    'Marisa cornuarietis',
    'Misgurnus anguillicaudatus',
    'Misgurnus bipartitus',
    'Morone americana',
    'Mulinia lateralis',
    'Muntiacus reevesi',
    'Myocastor coypus',
    'Nasua nasua',
    'Nyctereutes procyonoides',
    'Obama nungara',
    'Ondatra zibethicus',
    'Orconectes limosus',
    'Orconectes virilis',
    'Oxyura jamaicensis',
    'Pacifastacus leniusculus',
    'Perccottus glenii',
    'Platydemus manokwari',
    'Plotosus lineatus',
    'Procambarus clarkii',
    'Procambarus virginalis',
    'Procyon lotor',
    'Pseudorasbora parva',
    'Pycnonotus cafer',
    'Pycnonotus jocosus',
    'Sciurus carolinensis',
    'Sciurus niger',
    'Solenopsis geminata',
    'Solenopsis invicta',
    'Solenopsis richteri',
    'Tamias sibiricus',
    'Eutamias sibiricus',
    'Threskiornis aethiopicus',
    'Trachemys scripta',
    'Vespa mandarinia',
    'Wasmannia auropunctata',
    'Xenopus laevis',
  ].map(normalizeScientificName),
);

export interface EuInvasiveNotice {
  /** Date de la version de la liste consultée (ISO). */
  version: string;
  url: string;
}

/** Inscription d'un taxon sur la liste de l'Union, d'après son nom scientifique (null : non inscrit). */
export function euInvasiveNotice(
  scientificName: string | null | undefined,
): EuInvasiveNotice | null {
  const species = normalizeScientificName(scientificName ?? '')
    .split(' ')
    .slice(0, 2)
    .join(' ');
  return LISTED_ANIMALS.has(species) ? { ...EU_INVASIVE_LIST } : null;
}
