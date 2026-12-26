/**
 * Test optionnel : vrai runtime local Workerd et Durable Object SQLite.
 * Installer Miniflare sans changer les dépendances du projet (voir README).
 * Toutes les requêtes sortantes sont capturées : aucun appel à l'API réelle.
 */
import { Miniflare, Response } from 'miniflare';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const calls = [];
const env = {
  SCHEDULER_ENABLED: 'true', BACKEND_URL: 'https://api.example.test',
  AUTOMATION_SECRET: 'test-automation-'.repeat(3),
  SCHEDULER_SECRET: 'test-registration-'.repeat(3),
};
const mf = new Miniflare({
  modules: true,
  compatibilityDate: '2026-06-01',
  scriptPath: fileURLToPath(new URL('../src/index.mjs', import.meta.url)),
  modulesRoot: fileURLToPath(new URL('../', import.meta.url)),
  durableObjects: { SCHEDULER: { className: 'ReminderScheduler', useSQLite: true } },
  bindings: env,
  outboundService: async (request) => {
    calls.push({
      url: request.url, method: request.method,
      auth: request.headers.get('authorization'),
    });
    if (request.url !== 'https://api.example.test/internal/automation/tick') {
      return new Response('Unexpected destination', { status: 500 });
    }
    return Response.json({ nextWakeAt: null });
  },
});

async function post(nextWakeAt, secret) {
  const result = await mf.dispatchFetch('http://worker.test/schedule', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + secret, 'content-type': 'application/json' },
    body: JSON.stringify({ nextWakeAt }),
  });
  return { status: result.status, body: await result.text() };
}

async function until(predicate) {
  for (let i = 0; i < 150; i++) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Aucun réveil SQLite local observé');
}

try {
  await mf.ready;
  assert.equal((await post(Date.now() + 4000, 'incorrect')).status, 401);
  assert.equal((await post(Date.now() + 4000, env.SCHEDULER_SECRET)).status, 202);
  await until(() => calls.length >= 1);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].auth, 'Bearer ' + env.AUTOMATION_SECRET);
  await until(() => calls.length >= 2); // l'échéance a survécu au premier passage
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].auth, 'Bearer ' + env.AUTOMATION_SECRET);
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.equal(calls.length, 2);
  console.log('Workerd SQLite : inscription, alarme de réconciliation, alarme suivante : OK');
} finally {
  await mf.dispose();
}
