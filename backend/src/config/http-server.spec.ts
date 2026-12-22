import { Agent, createServer, get, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  HEADERS_TIMEOUT_MS,
  KEEP_ALIVE_TIMEOUT_MS,
  configureHttpServer,
  drainIdleConnections,
} from './http-server';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('configureHttpServer', () => {
  let server: Server;
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });

  afterEach(async () => {
    agent.destroy();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(() => resolve(undefined)));
  });

  it('garde les connexions plus longtemps que le répartiteur (60 s) et les en-têtes au-delà', () => {
    server = createServer();
    configureHttpServer(server);
    expect(server.keepAliveTimeout).toBe(KEEP_ALIVE_TIMEOUT_MS);
    expect(server.keepAliveTimeout).toBeGreaterThan(60_000);
    expect(HEADERS_TIMEOUT_MS).toBeGreaterThan(KEEP_ALIVE_TIMEOUT_MS);
    expect(server.requestTimeout).toBeGreaterThanOrEqual(HEADERS_TIMEOUT_MS);
  });

  it('un arrêt demandé pendant une requête la laisse finir, puis se termine aussitôt', async () => {
    server = createServer((_req, res) => {
      setTimeout(() => res.end('fini'), 300);
    });
    configureHttpServer(server);
    await new Promise((resolve) =>
      server.listen(0, '127.0.0.1', () => resolve(undefined)),
    );
    const { port } = server.address() as AddressInfo;

    const answer = new Promise<string>((resolve, reject) => {
      get({ port, host: '127.0.0.1', agent }, (res) => {
        let body = '';
        res.on('data', (chunk: Buffer) => (body += chunk.toString()));
        res.on('end', () => resolve(body));
      }).on('error', reject);
    });
    await wait(100);

    const stopDraining = drainIdleConnections(server);
    const started = Date.now();
    const closed = new Promise((resolve) =>
      server.close(() => resolve(undefined)),
    );

    await expect(answer).resolves.toBe('fini');
    await closed;
    stopDraining();
    // Sans drainage, l'attente durerait keepAliveTimeout (120 s).
    expect(Date.now() - started).toBeLessThan(3000);
  });
});
