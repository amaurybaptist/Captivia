/** Durées de cache par type de données, en secondes. */

export interface CacheConfig {
  species: number; // 24h = 86400 secondes
  media: number; // 1h = 3600 secondes
  search: number; // 1h = 3600 secondes
}

export const CACHE_CONFIG: CacheConfig = {
  species: parseInt(process.env.CACHE_TTL_SPECIES || '86400', 10),
  media: parseInt(process.env.CACHE_TTL_MEDIA || '3600', 10),
  search: parseInt(process.env.CACHE_TTL_SEARCH || '3600', 10),
};

/**
 * Obtient le TTL pour une clé spécifique
 */
export function getCacheTTL(key: string): number {
  if (key.startsWith('species:')) return CACHE_CONFIG.species;
  if (key.startsWith('media:')) return CACHE_CONFIG.media;
  if (key.startsWith('search:')) return CACHE_CONFIG.search;
  return CACHE_CONFIG.species; // Valeur par défaut
}

/**
 * Obtient le TTL par défaut
 */
export function getDefaultCacheTTL(): number {
  return CACHE_CONFIG.species;
}
