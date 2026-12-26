import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { ReminderScheduler } from '../src/index.mjs';
import { LEASE_MS, WATCHDOG_MS, PREWARM_MS } from '../src/constants.mjs';

// Simulation volontaire du storage transactionnel ; aucun appel externe ni secret réel.
class Storage {
  map = new Map();
  alarmAt = null;
  pending = Promise.resolve();
  transaction(fn) {
    const run = this.pending.then(fn);
    this.pending = run.catch(() => {});
    return run;
  }
  async get(key) { return structuredClone(this.map.get(key)); }
  async put(key, value) { this.map.set(key, structuredClone(value)); }
  async getAlarm() { return this.alarmAt; }
  async setAlarm(at) { this.alarmAt = at; }
  async deleteAlarm() { this.alarmAt = null; }
}

const now0 = 1_800_000_000_000;
const setup = (t) => {
  let now = now0;
  t.mock.method(Date, 'now', () => now);
  const storage = new Storage();
  const env = {
    SCHEDULER_ENABLED: 'true', BACKEND_URL: 'https://api.example.test',
    AUTOMATION_SECRET: 'test-automation-'.repeat(3),
    SCHEDULER_SECRET: 'test-registration-'.repeat(3),
  };
  let instance = new ReminderScheduler({ storage }, env);
  env.SCHEDULER = {
    idFromName: (name) => name,
    get: () => ({ fetch: (url, init) => instance.fetch(new Request(url, init)) }),
  };
  const time = (at) => { now = at; };
  const call = (nextWakeAt, auth = env.SCHEDULER_SECRET, path = '/schedule') =>
    worker.fetch(new Request('https://worker.example.test' + path, {
      method: 'POST', headers: { authorization: 'Bearer ' + auth },
      body: JSON.stringify({ nextWakeAt }),
    }), env);
  const run = async () => {
    // Une alarme en cours ne figure plus dans getAlarm().
    storage.alarmAt = null;
    await instance.alarm();
  };
  const restart = () => { instance = new ReminderScheduler({ storage }, env); };
  const tickResponse = (nextWakeAt) => Response.json({ nextWakeAt });
  return { storage, env, time, call, run, restart, tickResponse };
};

test('routes fermées par défaut, secrets distincts et solides, origine HTTPS fixe', async (t) => {
  const x = setup(t);
  x.env.SCHEDULER_ENABLED = 'false';
  assert.equal((await x.call(now0 + 5000)).status, 503);
  x.env.SCHEDULER_ENABLED = 'true';
  assert.equal((await x.call(now0 + 5000, 'incorrect')).status, 401);
  assert.equal((await x.call(now0 + 5000, x.env.SCHEDULER_SECRET, '/watchdog')).status, 404);
  assert.equal((await x.call('1800000005000')).status, 400);
  assert.equal((await x.call(now0 - 20 * 60_000)).status, 400);
  assert.equal((await x.call(now0 + 2 * 24 * 60 * 60_000)).status, 400);
  x.env.BACKEND_URL = 'https://api.example.test@wrong.example.test';
  assert.equal((await x.call(now0 + 5000)).status, 503);
  x.env.BACKEND_URL = 'https://api.example.test';
  x.env.AUTOMATION_SECRET = x.env.SCHEDULER_SECRET;
  assert.equal((await x.call(now0 + 5000)).status, 503);
  assert.equal(x.storage.alarmAt, null);
});

test('réconciliation initiale puis silence pendant une heure, pas de keepalive', async (t) => {
  const x = setup(t);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push({ url, opts });
    return x.tickResponse(null);
  });
  const waits = [];
  await worker.scheduled({}, x.env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.equal(calls.length, 0);
  assert.equal(x.storage.alarmAt, now0 + 1);
  x.time(now0 + 1);
  await x.run();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.example.test/internal/automation/tick');
  assert.equal(calls[0].opts.method, 'POST');
  assert.equal(calls[0].opts.headers.authorization, 'Bearer ' + x.env.AUTOMATION_SECRET);
  assert.equal(calls[0].opts.redirect, 'manual');
  assert.equal(x.storage.alarmAt, now0 + 1 + WATCHDOG_MS);
  x.restart();
  await x.run(); // Réveil prématuré, sans réseau.
  assert.equal(calls.length, 1);
});

test('échéance connue : préchauffe avant l’heure, jamais de notification avant', async (t) => {
  const x = setup(t);
  const due = now0 + 10 * 60_000;
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push({ url, opts, at: Date.now() });
    return url.endsWith('/health') ? new Response('ok') : x.tickResponse(null);
  });
  assert.equal((await x.call(due)).status, 202);
  x.time(now0 + 1);
  await x.run(); // lancement
  assert.equal(x.storage.alarmAt, due - PREWARM_MS);
  x.time(due - PREWARM_MS);
  await x.run();
  assert.equal(calls[1].url, 'https://api.example.test/health');
  assert.equal(calls[1].opts.headers.authorization, undefined);
  assert.equal(x.storage.alarmAt, due);
  x.time(due);
  await x.run();
  assert.equal(calls[2].url, 'https://api.example.test/internal/automation/tick');
  assert.equal(calls[2].at, due);
  assert.equal(x.storage.alarmAt, due + WATCHDOG_MS);
});

test('les arrivées concurrentes/hors ordre ne repoussent jamais une échéance', async (t) => {
  const x = setup(t);
  let finish;
  let entered;
  const enteredPromise = new Promise((resolve) => { entered = resolve; });
  t.mock.method(globalThis, 'fetch', () => {
    entered();
    return new Promise((resolve) => { finish = resolve; });
  });
  assert.equal((await x.call(now0 + 30 * 60_000)).status, 202);
  x.time(now0 + 1);
  const active = x.run();
  await enteredPromise;
  const urgent = now0 + 5 * 60_000;
  assert.equal((await x.call(urgent)).status, 202);
  assert.equal((await x.call(now0 + 40 * 60_000)).status, 202);
  finish(x.tickResponse(now0 + 20 * 60_000));
  await active;
  assert.equal(x.storage.alarmAt, urgent - PREWARM_MS);
});

test('échec réseau : nouvel essai explicite, croissant et état durable lors du redémarrage', async (t) => {
  const x = setup(t);
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    attempts++;
    if (attempts === 1) return new Response('not ready', { status: 503 });
    if (attempts === 2) return Response.json({ unexpected: true });
    return x.tickResponse(null);
  });
  await x.call(now0 + 30 * 60_000);
  x.time(now0 + 1);
  await x.run();
  assert.equal(x.storage.alarmAt, now0 + 1 + 60_000);
  x.restart();
  x.time(x.storage.alarmAt);
  await x.run();
  assert.equal(x.storage.alarmAt, now0 + 1 + 180_000);
  x.time(x.storage.alarmAt);
  await x.run();
  assert.equal(attempts, 3);
  assert.equal(x.storage.alarmAt, now0 + 30 * 60_000 - PREWARM_MS);
});

test('redémarrage brutal pendant le tick : bail durable, reprise sans avancer faussement', async (t) => {
  const x = setup(t);
  let finish;
  let entered;
  const enteredPromise = new Promise((resolve) => { entered = resolve; });
  let calls = 0;
  t.mock.method(globalThis, 'fetch', () => {
    calls++;
    if (calls === 1) {
      entered();
      return new Promise((resolve) => { finish = resolve; });
    }
    return Promise.resolve(x.tickResponse(null));
  });
  await x.call(now0);
  const interrupted = x.run();
  await enteredPromise;
  assert.equal(x.storage.alarmAt, now0 + LEASE_MS);
  x.restart();
  x.time(now0 + LEASE_MS);
  await x.run();
  assert.equal(calls, 2);
  assert.equal(x.storage.alarmAt, now0 + LEASE_MS + WATCHDOG_MS);
  // Un ancien résultat très tardif ne peut plus écraser le nouveau passage.
  finish(x.tickResponse(now0 + 10_000));
  await interrupted;
  assert.equal(x.storage.alarmAt, now0 + LEASE_MS + WATCHDOG_MS);
});

test('une nouvelle échéance dans les 30 secondes n’est pas repoussée à la minute suivante', async (t) => {
  const x = setup(t);
  const due = now0 + 29_000;
  t.mock.method(globalThis, 'fetch', async () => x.tickResponse(due));
  await x.call(now0);
  await x.run();
  assert.equal(x.storage.alarmAt, due);
});
