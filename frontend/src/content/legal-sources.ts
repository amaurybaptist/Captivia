/**
 * Administration à interroger sur le droit de détenir un animal, par pays (par Région en Belgique).
 * Sert quand aucun texte cité ne répond pour l'espèce : une ligne citée porte sa propre administration.
 */
export interface LegalAuthority {
  /** Pays (ISO 3166-1) ou Région (3166-2). */
  country: string;
  lang: string;
  name: string;
  url: string;
}

export const LEGAL_AUTHORITIES: readonly LegalAuthority[] = [
  { country: 'FR', lang: 'fr', name: 'Préfecture (direction départementale de la protection des populations)', url: 'https://lannuaire.service-public.gouv.fr/navigation/ddpp' },
  { country: 'BE-WAL', lang: 'fr', name: 'Service public de Wallonie (SPW)', url: 'https://permis-environnement.spw.wallonie.be/home/ressources/choix-des-rubriques.html' },
  { country: 'BE-VLG', lang: 'nl', name: 'Dienst Dierenwelzijn, Vlaamse overheid', url: 'https://www.vlaanderen.be/huisdierinfo/adopteren-en-verkoop/welke-zoogdieren-mag-je-houden' },
  { country: 'BE-BRU', lang: 'fr', name: 'Bruxelles Environnement', url: 'https://environnement.brussels/citoyen/agir-pour-lenvironnement/veiller-au-bien-etre-animal/quel-animal-pouvez-vous-adopter-ou-detenir' },
  { country: 'CH', lang: 'fr', name: 'Services vétérinaires cantonaux et Office fédéral de la sécurité alimentaire et des affaires vétérinaires (OSAV)', url: 'https://www.blv.admin.ch/fr/detention-animaux' },
  { country: 'LU', lang: 'fr', name: 'Administration luxembourgeoise vétérinaire et alimentaire (ALVA)', url: 'https://guichet.public.lu/fr/citoyens/famille-education/animaux/detention-animaux.html' },
  { country: 'DE', lang: 'de', name: 'Naturschutzbehörden der Länder (Verzeichnis des Bundesamts für Naturschutz)', url: 'https://www.bfn.de/zustaendigkeiten-im-artenschutzvollzug' },
  { country: 'ES', lang: 'es', name: 'Dirección General de Derechos de los Animales', url: 'https://www.dsca.gob.es/es/derechos-sociales/derechos-animales' },
  { country: 'IT', lang: 'it', name: 'Ministero della Salute', url: 'https://www.salute.gov.it' },
  { country: 'PT', lang: 'pt', name: 'Instituto da Conservação da Natureza e das Florestas (ICNF)', url: 'https://www.icnf.pt' },
  { country: 'GB', lang: 'en', name: 'Your local council and Defra (GOV.UK)', url: 'https://www.gov.uk/licence-wild-animal' },
];

/** Recherche Species+ (PNUE-WCMC, CITES) : annexes CITES et règlements de l'Union pour ce taxon. */
export function speciesPlusUrl(latin: string): string {
  return `https://www.speciesplus.net/species#/taxon_concepts?taxonomy=cites_eu&taxon_concept_query=${encodeURIComponent(latin)}`;
}

/** Animaux domestiques : ni annexe CITES ni liste d'espèces sauvages à consulter. */
const DOMESTIC = new Set(['canis lupus familiaris', 'canis familiaris', 'felis catus', 'equus caballus', 'bos taurus', 'capra hircus', 'ovis aries', 'sus scrofa domesticus', 'gallus gallus domesticus']);

export const isDomesticTaxon = (latin: string | null | undefined) => DOMESTIC.has((latin ?? '').trim().toLowerCase());
