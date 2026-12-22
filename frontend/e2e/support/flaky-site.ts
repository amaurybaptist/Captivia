import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test as base } from './test';

/**
 * Le site de production vu à travers un serveur capricieux : nouvelle publication, retour en arrière,
 * coupure au milieu d'un fichier, réseau qui ne répond plus. Le service worker est le vrai, et le
 * navigateur ne voit que ce relais.
 */
export interface FlakySite {
  url: string;
  /** Réécrit un fichier texte servi (ex. `/sw.js` d'une autre publication). */
  rewrite: Map<string, (body: string) => string>;
  /** Adresses coupées après le début de la réponse. */
  cut: (path: string) => boolean;
  /** Adresses laissées sans réponse. */
  hang: (path: string) => boolean;
  /** Le réseau revient : plus rien ne reste sans réponse. */
  wake: () => void;
  /** Adresses absentes de la publication en ligne. */
  missing: (path: string) => boolean;
  /** Requêtes reçues. */
  seen: string[];
}

export const test = base.extend<{ site: FlakySite }>({
  site: async ({}, provide) => {
    const origin = new URL(`http://127.0.0.1:${process.env.E2E_SMOKE_PORT ?? 3100}`);
    const never = () => false;
    const waiting = new Set<http.IncomingMessage>();
    const wake = () => {
      site.hang = never;
      for (const request of waiting) request.socket.destroy();
      waiting.clear();
    };
    const site: FlakySite = { url: '', rewrite: new Map(), cut: never, hang: never, wake, missing: never, seen: [] };
    const server = http.createServer((request, response) => {
      const path = request.url ?? '/';
      site.seen.push(path);
      if (site.hang(path)) return void waiting.add(request);
      if (site.missing(path)) return void response.writeHead(404, { 'content-type': 'text/plain' }).end('absent');
      // Sans compression : le contenu se réécrit et se coupe où l'on veut.
      const headers = { ...request.headers, 'accept-encoding': 'identity', host: `localhost:${origin.port}` };
      // Une réponse 304 n'a pas de corps à réécrire : le navigateur ne verrait jamais la nouvelle publication.
      delete headers['if-none-match'];
      delete headers['if-modified-since'];
      const upstream = http.request({ hostname: origin.hostname, port: origin.port, path, method: request.method, headers }, (answer) => {
        const chunks: Buffer[] = [];
        answer.on('data', (chunk: Buffer) => chunks.push(chunk));
        answer.on('end', () => {
          const rewrite = site.rewrite.get(path.split('?')[0]);
          const body = rewrite ? Buffer.from(rewrite(Buffer.concat(chunks).toString())) : Buffer.concat(chunks);
          const rest = { ...answer.headers, 'content-length': String(body.length) };
          delete rest['transfer-encoding'];
          response.writeHead(answer.statusCode ?? 502, rest);
          if (!site.cut(path)) return void response.end(body);
          response.write(body.subarray(0, Math.floor(body.length / 2)), () => request.socket.destroy());
        });
      });
      upstream.on('error', () => request.socket.destroy());
      request.pipe(upstream);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    site.url = `http://localhost:${(server.address() as AddressInfo).port}`;
    await provide(site);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  },
  baseURL: async ({ site }, provide) => provide(site.url),
});

export { expect };
