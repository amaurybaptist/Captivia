/**
 * Ce qui se lit sans réseau (docs/OFFLINE.md). Liste blanche : une route absente d'ici n'est jamais
 * écrite sur l'appareil.
 */

/** `account` : rattaché au compte ; `shared` : fiches publiques, identiques pour tout le monde. */
export type ReadScope = 'account' | 'shared';

const ACCOUNT_PATHS = [
  /^\/users\/me\/animals(\/|$)/,
  /^\/users\/me\/habitats(\/|$)/,
  /^\/users\/me\/expenses(\/|$)/,
  /^\/users\/me\/agenda(\/overview)?$/,
  /^\/users\/me\/notification-events$/,
  /^\/users\/me\/grade$/,
];
const SHARED_PATHS = [/^\/species\/\d+(\/|$)/, /^\/equipment$/, /^\/dangers(\/|$)/];

/** Liens et jetons d'accès (QR public, lien de garde, flux d'agenda) : jamais conservés. */
const SECRET_SEGMENT = /(token|link|share|secret)/i;

export interface ReadTarget {
  scope: ReadScope;
  pathname: string;
  /** Paramètres triés : deux appels équivalents partagent la même entrée. */
  search: string;
}

/** Cible de lecture hors ligne d'une requête, ou `null` si elle ne se conserve pas. */
export function readTarget(url: string, apiUrl: string, method: string | undefined, hasBearer: boolean): ReadTarget | null {
  if (method && method.toUpperCase() !== 'GET') return null;
  if (!url.startsWith(`${apiUrl}/`)) return null;
  const [pathname, query = ''] = url.slice(apiUrl.length).split('#')[0].split('?', 2);
  if (SECRET_SEGMENT.test(pathname)) return null;
  const params = new URLSearchParams(query);
  params.sort();
  const search = params.toString();
  if (hasBearer) return ACCOUNT_PATHS.some((path) => path.test(pathname)) ? { scope: 'account', pathname, search } : null;
  return SHARED_PATHS.some((path) => path.test(pathname)) ? { scope: 'shared', pathname, search } : null;
}
