#!/usr/bin/env node
// Diagnostic de charge local : requêtes GET anonymes uniquement, aucun accès production.
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

export const PROFILES = Object.freeze({
  frontend: ['/', '/especes', '/habitat', '/jeu'],
  api: ['/health', '/health/ready'],
});
export function validateOrigin(raw) {
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash) {
    throw new Error('Seul un serveur local de test est autorisé (pas de production).');
  }
  return url.origin;
}
function integer(raw, min, max, name) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(name + ' : entier entre ' + min + ' et ' + max);
  return n;
}
export function parseArgs(args) {
  const opts = { origin: 'http://127.0.0.1:3000', profile: 'frontend', requests: 20, concurrency: 2, timeoutMs: 10000 };
  const names = { '--origin': 'origin', '--profile': 'profile', '--requests': 'requests', '--concurrency': 'concurrency', '--timeout-ms': 'timeoutMs' };
  for (let i=0; i<args.length; i+=2) {
    const key = names[args[i]];
    if (!key || args[i+1] === undefined || args[i+1].startsWith('--')) throw new Error('Option invalide : ' + args[i]);
    opts[key] = args[i+1];
  }
  opts.origin = validateOrigin(opts.origin);
  if (!Object.hasOwn(PROFILES, opts.profile)) throw new Error('Profil attendu : frontend ou api.');
  opts.requests = integer(opts.requests, 1, 1000, 'requests');
  opts.concurrency = integer(opts.concurrency, 1, 20, 'concurrency');
  opts.timeoutMs = integer(opts.timeoutMs, 100, 30000, 'timeout');
  return opts;
}
export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b) => a-b);
  return Math.round(sorted[Math.max(0, Math.ceil(sorted.length * p)-1)]);
}
export async function runLoad(options, request = fetch) {
  const { origin, profile, requests, concurrency, timeoutMs } = parseArgs([
    '--origin', options.origin, '--profile', options.profile,
    '--requests', String(options.requests), '--concurrency', String(options.concurrency),
    '--timeout-ms', String(options.timeoutMs)
  ]);
  let next = 0, halted = false;
  const results = [];
  const paths = PROFILES[profile];
  const started = performance.now();
  async function worker() {
    while (!halted && next < requests) {
      const index = next++;
      const route = paths[index % paths.length];
      const time = performance.now();
      let status = 0, bytes = 0;
      try {
        const response = await request(origin + route, {
          method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
        });
        status = response.status;
        // On mesure aussi le téléchargement du corps, et jamais de cookie ou jeton.
        if (response.body) {
          for await (const chunk of response.body) {
            bytes += chunk.byteLength;
            if (bytes > 8 * 1024 * 1024) throw new Error('Réponse trop volumineuse');
          }
        }
      } catch {
        status = 0;
      }
      results.push({ route, status, bytes, ms: performance.now() - time });
      // Ne pas amplifier une limitation ou une panne ; les requêtes en cours se terminent.
      if (status === 429 || status >= 500 || status === 0) halted = true;
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, requests) }, () => worker()));
  const elapsed = Math.max(1, performance.now() - started);
  const successful = results.filter(r => r.status >= 200 && r.status < 300);
  const failed = results.length - successful.length;
  const byStatus = {};
  for (const { status } of results) byStatus[status] = (byStatus[status] || 0) + 1;
  return {
    profile, planned: requests, completed: results.length, concurrency,
    successful: successful.length, failed, halted, byStatus,
    successfulP50Ms: percentile(successful.map(r => r.ms), .5),
    successfulP95Ms: percentile(successful.map(r => r.ms), .95),
    totalBytes: results.reduce((sum,r) => sum+r.bytes, 0),
    requestsPerSecond: Math.round(results.length * 10000 / elapsed) / 10,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await runLoad(parseArgs(process.argv.slice(2)));
    console.log(JSON.stringify(result, null, 2));
    if (result.failed || result.completed !== result.planned) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
