export interface TransformedSpecies {
  key: number;
  name: string;
  canonicalName: string;
  scientificName?: string;
  rank: string;
  kingdom: string;
  phylum: string;
  class: string;
  order: string;
  family: string;
  genus: string;
  status: string;
  vernacularNames: string[];
  iucnStatus?: string;
  distributions?: Distribution[];
  media?: Media[];
  metrics?: Metrics;
  occurrenceCount?: number;
  source: 'gbif' | 'cache' | 'multi';
  cachedAt?: Date;
}

export interface Distribution {
  country: string;
  countryIsoCode: string;
  status: string;
}

export interface Media {
  type: string;
  creator: string;
  identifier: string;
  title: string;
  license: string;
  url: string;
  /** Page source du média (fiche iNaturalist, Wikimedia Commons…). */
  references?: string;
  /** Type MIME (« image/jpeg »). */
  format?: string;
}

export interface Metrics {
  usage: number;
  issues: number;
  extensions: string[];
}

export interface TransformedSearchResult {
  results: TransformedSpecies[];
  total: number;
  source: 'gbif' | 'cache' | 'multi';
  cachedAt?: Date;
}
