/**
 * Garde-fou commun aux appels sortants vers des API tierces : description sûre des erreurs.
 * Le client HTTP lui-même (timeout, redirections, taille, retry, disjoncteur) est dans
 * `./http/external-http.service.ts`.
 */

/**
 * Description sûre d'une erreur d'appel externe : message + statut HTTP uniquement.
 * Ne JAMAIS logger l'objet AxiosError : il embarque `config.headers` (donc le header
 * `X-Authentication-Token` de Species+, les clés d'API, etc.) et la requête complète.
 */
export function describeHttpError(error: unknown): string {
  if (error && typeof error === 'object') {
    const err = error as {
      message?: unknown;
      response?: { status?: unknown };
      status?: unknown;
    };
    const message =
      typeof err.message === 'string' ? err.message : 'unknown error';
    const status = err.response?.status ?? err.status;
    return typeof status === 'number' ? `${message} (HTTP ${status})` : message;
  }
  return typeof error === 'string' ? error : 'unknown error';
}
