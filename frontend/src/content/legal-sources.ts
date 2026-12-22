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
  { country: 'FR', lang: 'fr', name: 'Service-Public.gouv.fr, nouveaux animaux de compagnie', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F34922' },
  { country: 'BE-WAL', lang: 'fr', name: 'Bien-être animal, Service public de Wallonie', url: 'https://bienetreanimal.wallonie.be/liste-positive' },
  { country: 'BE-VLG', lang: 'nl', name: 'Dierenwelzijn, Vlaamse overheid', url: 'https://www.vlaanderen.be/huisdierinfo/adopteren-en-verkoop/welke-zoogdieren-mag-je-houden' },
  { country: 'BE-BRU', lang: 'fr', name: 'Bruxelles Environnement', url: 'https://environnement.brussels/citoyen/agir-pour-lenvironnement/veiller-au-bien-etre-animal/quel-animal-pouvez-vous-adopter-ou-detenir' },
  { country: 'CH', lang: 'fr', name: 'Service vétérinaire du canton où l\'animal est détenu (autorisations) ; Office fédéral de la sécurité alimentaire et des affaires vétérinaires (OSAV)', url: 'https://www.blv.admin.ch/fr/detention-animaux' },
  { country: 'LU', lang: 'fr', name: 'Administration luxembourgeoise vétérinaire et alimentaire (ALVA) ; administration communale pour la déclaration des chiens', url: 'https://guichet.public.lu/fr/citoyens/famille-education/animaux/detention-animaux.html' },
  { country: 'DE', lang: 'de', name: 'Bundesamt für Naturschutz, CITES und Artenschutz', url: 'https://www.bfn.de/thema/cites' },
  { country: 'ES', lang: 'es', name: 'Ministerio para la Transición Ecológica, especies exóticas invasoras', url: 'https://www.miteco.gob.es/es/biodiversidad/temas/conservacion-de-especies/especies-exoticas-invasoras/ce-eei-catalogo.html' },
  { country: 'IT', lang: 'it', name: "Ministero dell'Ambiente e della Sicurezza energetica, CITES", url: 'https://www.mase.gov.it/portale/web/guest/-/cites' },
  { country: 'PT', lang: 'pt', name: 'Instituto da Conservação da Natureza e das Florestas', url: 'https://www.icnf.pt/cites' },
  { country: 'GB', lang: 'en', name: 'Autorité locale (district, borough ou council) pour la licence ; Defra / APHA pour les notifications', url: 'https://www.gov.uk/licence-wild-animal' },
];

/** Recherche Species+ (PNUE-WCMC, CITES) : annexes CITES et règlements de l'Union pour ce taxon. */
export function speciesPlusUrl(latin: string): string {
  return `https://www.speciesplus.net/species#/taxon_concepts?taxonomy=cites_eu&taxon_concept_query=${encodeURIComponent(latin)}`;
}

/** Animaux domestiques : ni annexe CITES ni liste d'espèces sauvages à consulter. */
const DOMESTIC = new Set(['canis lupus familiaris', 'canis familiaris', 'felis catus', 'equus caballus', 'bos taurus', 'capra hircus', 'ovis aries', 'sus scrofa domesticus', 'gallus gallus domesticus']);

export const isDomesticTaxon = (latin: string | null | undefined) => DOMESTIC.has((latin ?? '').trim().toLowerCase());
