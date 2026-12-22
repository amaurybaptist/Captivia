import type { Server } from 'node:http';

/**
 * Le répartiteur de Render garde ses connexions ouvertes plus longtemps que les 5 s par défaut
 * de Node : une requête envoyée sur une connexion que Node vient de fermer revient en 502.
 */
export const KEEP_ALIVE_TIMEOUT_MS = 120_000;
/** Doit dépasser keepAliveTimeout, sinon Node coupe une connexion encore réutilisable. */
export const HEADERS_TIMEOUT_MS = 125_000;
/** Réception d'une requête entière : une photo de 8 Mo sur un réseau mobile lent. */
export const REQUEST_TIMEOUT_MS = 180_000;
const DRAIN_INTERVAL_MS = 250;

export function configureHttpServer(server: Server): void {
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;
}

/**
 * À l'arrêt, une connexion dont la dernière requête se termine après `server.close()` resterait
 * ouverte tout keepAliveTimeout et bloquerait `app.close()` jusqu'à l'arrêt forcé.
 */
export function drainIdleConnections(server: Server): () => void {
  const timer = setInterval(
    () => server.closeIdleConnections(),
    DRAIN_INTERVAL_MS,
  );
  timer.unref();
  return () => clearInterval(timer);
}
