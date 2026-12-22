/**
 * Où vérifier le droit de détenir un animal : pages officielles, dans la langue de chaque pays
 * (consultées en décembre 2026). Captivia n'affiche aucun statut national non relu : ces liens en
 * tiennent lieu. La Belgique, compétence régionale, a son propre encart (`BelgianLegalNotice`).
 */
export interface LegalSource {
  country: string;
  lang: string;
  title: string;
  url: string;
}

export const LEGAL_SOURCES: readonly LegalSource[] = [
  { country: 'FR', lang: 'fr', title: 'Nouvel animal de compagnie (Nac) : quelles sont les règles ?', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F34922' },
  { country: 'DE', lang: 'de', title: 'CITES und Artenschutz, Bundesamt für Naturschutz', url: 'https://www.bfn.de/thema/cites' },
  { country: 'ES', lang: 'es', title: 'Catálogo Español de Especies Exóticas Invasoras', url: 'https://www.miteco.gob.es/es/biodiversidad/temas/conservacion-de-especies/especies-exoticas-invasoras/ce-eei-catalogo.html' },
  { country: 'IT', lang: 'it', title: "CITES, Ministero dell'Ambiente e della Sicurezza energetica", url: 'https://www.mase.gov.it/portale/web/guest/-/cites' },
  { country: 'PT', lang: 'pt', title: 'CITES, Instituto da Conservação da Natureza e das Florestas', url: 'https://www.icnf.pt/cites' },
];

/** Pays de la langue de l'app en tête, les autres ensuite. */
export function legalSourcesFor(locale: string): LegalSource[] {
  return [...LEGAL_SOURCES].sort((a, b) => Number(b.lang === locale) - Number(a.lang === locale));
}

/** Recherche Species+ (PNUE-WCMC, CITES) : annexes CITES et règlements de l'Union pour ce taxon. */
export function speciesPlusUrl(latin: string): string {
  return `https://www.speciesplus.net/species#/taxon_concepts?taxonomy=cites_eu&taxon_concept_query=${encodeURIComponent(latin)}`;
}

/** Animaux domestiques : ni annexe CITES ni liste d'espèces sauvages à consulter. */
const DOMESTIC = new Set(['canis lupus familiaris', 'canis familiaris', 'felis catus', 'equus caballus', 'bos taurus', 'capra hircus', 'ovis aries', 'sus scrofa domesticus', 'gallus gallus domesticus']);

export const isDomesticTaxon = (latin: string | null | undefined) => DOMESTIC.has((latin ?? '').trim().toLowerCase());
