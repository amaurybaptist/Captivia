/**
 * Réveil auxiliaire de l'API : aucun compte, identifiant de soin ni contenu de notification.
 * Les rappels et leur droit d'envoi restent exclusivement décidés par Captivia (Neon).
 */
import { WATCHDOG_MS, PREWARM_MS, LEASE_MS, TICK_TIMEOUT_MS } from './constants.mjs';
const MIN_PREWARM_MS = 30_000;
const MIN_RETRY_MS = 60_000;
const STATE_KEY = 'schedule-v1';
const MAX_SCHEDULE_MS = 24 * 60 * 60_000;
const MAX_REGISTRATION_LAG_MS = 10 * 60_000;
const KEY_MIN_LENGTH = 32;

const minimum = (...values) => Math.min(...values.filter((value) => value !== null));
const earlier = (a, b) => a === null ? b : b === null ? a : Math.min(a, b);
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const fresh = (now) => ({
  pendingAt: null, prewarmedFor: null, retryAt: null,
  watchdogAt: now, failures: 0, lease: null,
});

function backendOrigin(env) {
  const url = new URL(env.BACKEND_URL);
  if (url.protocol !== 'https:' || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Invalid backend origin');
  }
  return url.origin;
}

function configured(env) {
  if (env.SCHEDULER_ENABLED !== 'true' ||
      typeof env.AUTOMATION_SECRET !== 'string' ||
      typeof env.SCHEDULER_SECRET !== 'string' ||
      env.AUTOMATION_SECRET.length < KEY_MIN_LENGTH ||
      env.SCHEDULER_SECRET.length < KEY_MIN_LENGTH ||
      env.AUTOMATION_SECRET === env.SCHEDULER_SECRET) return false;
  try {
    backendOrigin(env);
    return true;
  } catch {
    return false;
  }
}

/** Comparaison de deux condensats de longueur constante ; jamais de jeton dans un journal. */
async function authorized(request, secret) {
  const given = request.headers.get('authorization') ?? '';
  if (given.length > 1024) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([given, 'Bearer ' + secret].map(async (s) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(s)))));
  let delta = 0;
  for (let i = 0; i < a.length; i++) delta |= a[i] ^ b[i];
  return delta === 0;
}

function validEpoch(value, now) {
  return Number.isSafeInteger(value) &&
    value >= now - MAX_REGISTRATION_LAG_MS && value <= now + MAX_SCHEDULE_MS;
}

/** Seuls les futurs réveils connus sont préchauffés, pas le filet de réconciliation. */
function prewarmAt(state, now) {
  const pending = state.pendingAt;
  if (pending === null || state.prewarmedFor === pending ||
      pending - now < MIN_PREWARM_MS ||
      pending >= minimum(state.watchdogAt, state.retryAt)) return null;
  return Math.max(now + 1, pending - PREWARM_MS);
}

function nextAlarm(state, now) {
  if (state.lease) return Math.max(now + 1, state.lease.until);
  return Math.max(now + 1, minimum(
    state.pendingAt, state.retryAt, state.watchdogAt, prewarmAt(state, now)));
}

/**
 * Le Worker public ne relaie jamais une URL fournie par le client. Le DO n'est accessible
 * qu'au travers du binding privé. Revérification des secrets/config à chaque réveil.
 */
export default {
  async fetch(request, env) {
    if (!configured(env)) return json({ error: 'disabled' }, 503);
    if (new URL(request.url).pathname !== '/schedule' || request.method !== 'POST') {
      return json({ error: 'not_found' }, 404);
    }
    if (!await authorized(request, env.SCHEDULER_SECRET)) {
      return json({ error: 'unauthorized' }, 401);
    }
    const length = request.headers.get('content-length');
    if (length !== null && Number(length) > 256) return json({ error: 'invalid' }, 400);
    let nextWakeAt;
    try {
      const raw = await request.text();
      if (raw.length > 256) throw new Error('oversize');
      ({ nextWakeAt } = JSON.parse(raw));
    } catch {
      return json({ error: 'invalid' }, 400);
    }
    if (!validEpoch(nextWakeAt, Date.now())) return json({ error: 'invalid' }, 400);
    const stub = env.SCHEDULER.get(env.SCHEDULER.idFromName('captivia-v1'));
    return stub.fetch('https://scheduler.internal/schedule', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nextWakeAt }),
    });
  },

  // Répare l'alarme oubliée (ou démarre le premier passage). Aucun appel à Render ici.
  async scheduled(_event, env, ctx) {
    if (!configured(env)) return;
    const stub = env.SCHEDULER.get(env.SCHEDULER.idFromName('captivia-v1'));
    ctx.waitUntil(stub.fetch('https://scheduler.internal/watchdog', { method: 'POST' })
      .then((response) => {
        if (!response.ok) throw new Error('Scheduler watchdog failed');
      }));
  },
};

/** Objet SQLite unique : stocke uniquement des époques UTC et un bail technique aléatoire. */
export class ReminderScheduler {
  constructor(ctx, env) {
    this.storage = ctx.storage;
    this.env = env;
  }

  /**
   * SQLite : transaction brève, sans appel réseau. Les modifications d'état et de l'alarme
   * sont persistées ensemble (API storage de la classe SQLite).
   */
  async change(update) {
    return this.storage.transaction(async () => {
      const now = Date.now();
      const state = await this.storage.get(STATE_KEY) ?? fresh(now);
      const old = JSON.stringify(state);
      const result = update(state, now);
      if (JSON.stringify(state) !== old) await this.storage.put(STATE_KEY, state);
      const desired = nextAlarm(state, now);
      const current = await this.storage.getAlarm();
      if (desired !== current) await this.storage.setAlarm(desired);
      return result;
    });
  }

  async fetch(request) {
    if (request.method !== 'POST' || !configured(this.env)) return json({}, 503);
    const { pathname } = new URL(request.url);
    if (pathname === '/watchdog') {
      await this.change(() => null);
      return json({ ok: true });
    }
    if (pathname !== '/schedule') return json({}, 404);
    const { nextWakeAt } = await request.json();
    if (!validEpoch(nextWakeAt, Date.now())) return json({ error: 'invalid' }, 400);
    await this.change((state) => {
      // Un message arrivé dans le désordre ne peut jamais repousser un réveil.
      state.pendingAt = earlier(state.pendingAt, nextWakeAt);
    });
    return json({ accepted: true }, 202);
  }

  async alarm() {
    if (!configured(this.env)) {
      await this.storage.deleteAlarm();
      return;
    }
    const claim = await this.change((state, now) => {
      if (state.lease && state.lease.until > now) return null;
      const expired = !!state.lease;
      const due = expired || minimum(state.pendingAt, state.retryAt, state.watchdogAt) <= now;
      // Sur les échecs de préchauffage, le passage à l'heure prévue reste armé.
      const warm = !due && prewarmAt(state, now) !== null &&
        prewarmAt(state, now) <= now + 1;
      if (!due && !warm) return null;
      const lease = {
        id: crypto.randomUUID(),
        kind: due ? 'tick' : 'warm',
        until: now + LEASE_MS,
        prewarmFor: warm ? state.pendingAt : null,
      };
      state.lease = lease;
      if (due) {
        if (state.pendingAt !== null && state.pendingAt <= now) state.pendingAt = null;
        state.retryAt = null;
        state.watchdogAt = now + WATCHDOG_MS;
      }
      return lease;
    });
    if (!claim) return;

    let success = false;
    let nextWakeAt = null;
    try {
      const origin = backendOrigin(this.env);
      if (claim.kind === 'warm') {
        // La sonde /health ne consulte pas Neon. Ne jamais expédier avant l'heure.
        const response = await fetch(origin + '/health', {
          redirect: 'manual', signal: AbortSignal.timeout(PREWARM_MS - 5_000),
          headers: { 'cache-control': 'no-store' },
        });
        success = response.ok;
      } else {
        const response = await fetch(origin + '/internal/automation/tick', {
          method: 'POST', redirect: 'manual',
          signal: AbortSignal.timeout(TICK_TIMEOUT_MS),
          headers: {
            authorization: 'Bearer ' + this.env.AUTOMATION_SECRET,
            'content-type': 'application/json', 'cache-control': 'no-store',
          },
          body: '{}',
        });
        if (response.status !== 200) throw new Error('Tick failed');
        const result = await response.json();
        if (result?.nextWakeAt !== null && !validEpoch(result?.nextWakeAt, Date.now())) {
          throw new Error('Malformed tick response');
        }
        nextWakeAt = result.nextWakeAt;
        success = true;
      }
    } catch {
      // Aucun détail de requête/réponse, ni jeton, ni données métier.
      console.warn('Captivia scheduler: backend unreachable');
    }
    await this.change((state, now) => {
      if (state.lease?.id !== claim.id) return;
      state.lease = null;
      if (claim.kind === 'warm') {
        state.prewarmedFor = claim.prewarmFor;
        return;
      }
      if (success) {
        state.failures = 0;
        state.watchdogAt = now + WATCHDOG_MS;
        // Pendant fetch, un compte a pu modifier une échéance : fusion, jamais écrasement.
        if (nextWakeAt !== null) state.pendingAt = earlier(
          state.pendingAt, nextWakeAt > now ? nextWakeAt : now + MIN_RETRY_MS);
      } else {
        state.failures = Math.min(7, state.failures + 1);
        // Couvrir une panne plus longue que les six retries natifs, sans boucle agressive.
        state.retryAt = now + Math.min(WATCHDOG_MS, MIN_RETRY_MS * 2 ** (state.failures - 1));
      }
    });
  }
}
