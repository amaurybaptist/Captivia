/**
 * Masquage des secrets d'URL avant envoi à Sentry.
 *
 * Le lien de réinitialisation de mot de passe porte son jeton dans `?token=…` : sans filtrage, il
 * partirait dans `request.url`, le nom de transaction, les breadcrumbs (navigation / fetch) et les
 * spans. Les fonctions sont génériques (pas de dépendance au SDK) pour rester testables.
 */

export const FILTERED = '[Filtered]';

const TOKEN_PARAM = /([?&#;]|^)(token=)[^&#\s"']*/gi;
/** Lien d'une page publique d'animal (site et app) : il vaut accès, les noms de route sont gardés. */
const PUBLIC_SLUG = /((?:public\/animal|animal-public)(?:\/|\/?\?slug=))(?![[:])[^/?#&\s"'<>]+/gi;
/** Lien de garde : le jeton est le fragment de `/garde#…` (site et app), et il vaut accès. */
const CARE_SHARE_PAGE = /(\/garde\/?(?:index\.html)?(?:\?[^#\s"'<>]*)?#)(?![[])[^\s"'<>&]+/gi;
/** Le même jeton cité sans sa page (adresse relative, `location.hash`) : sa forme exacte suffit. */
const CARE_SHARE_HASH = /#[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g;
const MAX_DEPTH = 8;

/** Masque tout paramètre `token`, lien public d'animal et jeton de garde dans une chaîne. */
export function scrubTokenInString(value: string): string {
  return value
    .replace(TOKEN_PARAM, `$1$2${FILTERED}`)
    .replace(PUBLIC_SLUG, `$1${FILTERED}`)
    .replace(CARE_SHARE_PAGE, `$1${FILTERED}`)
    .replace(CARE_SHARE_HASH, `#${FILTERED}`);
}

function scrubValue(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return scrubTokenInString(value);
  if (depth >= MAX_DEPTH || value === null || typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = scrubValue(value[i], depth + 1);
    return value;
  }

  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    // Query sous forme d'objet : { token: '…' }.
    record[key] = key.toLowerCase() === 'token' ? FILTERED : scrubValue(record[key], depth + 1);
  }
  return record;
}

/**
 * Masque (en place) les paramètres `token` d'un événement Sentry : request.url / query_string /
 * headers (Referer), transaction, breadcrumbs, spans, contexts. Retourne l'événement.
 */
export function scrubSentryEvent<T>(event: T): T {
  if (event && typeof event === 'object') {
    scrubValue(event, 0);
  }
  return event;
}
