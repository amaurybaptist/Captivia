/**
 * Réveil de l'API : l'hébergement l'endort après un quart d'heure sans visite et met près d'une
 * minute à la relancer. On attend sa réponse sur `/health`, sans effet, avant de relire ou de créer
 * une session d'essai : rejouer la création elle-même ouvrirait deux invités.
 */
import { useSyncExternalStore } from 'react';

/** Attente totale au plus. */
export const WAKE_LIMIT_MS = 75_000;
/** Une demande de santé restée sans réponse est relancée. */
const PROBE_TIMEOUT_MS = 10_000;
const PROBE_PAUSE_MS = 2_000;
/** Réponses du relais de l'hébergeur quand l'API n'est pas encore là. */
export const GATEWAY_STATUSES = [502, 503, 504];

let waking = false;
let shared: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

function setWaking(value: boolean) {
  if (waking === value) return;
  waking = value;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Vrai quand l'attente est assez longue pour la dire à l'écran. */
export function useApiWaking(): boolean {
  return useSyncExternalStore(subscribe, () => waking, () => false);
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

function probeSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

/** Demande de santé, fournie par `lib/api`, seul à appeler l'API. */
export type HealthProbe = (signal: AbortSignal | undefined) => Promise<{ status: number }>;

async function probe(health: HealthProbe, end: number): Promise<boolean> {
  for (;;) {
    if (offline()) return false;
    try {
      const response = await health(probeSignal(Math.max(1, Math.min(PROBE_TIMEOUT_MS, end - Date.now()))));
      // Toute autre réponse, même une erreur, vient d'une API réveillée.
      if (!GATEWAY_STATUSES.includes(response.status)) return true;
    } catch (err) {
      // Connexion refusée ou nom introuvable : attendre n'y changerait rien.
      if (err instanceof TypeError) return false;
    }
    if (Date.now() + PROBE_PAUSE_MS >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, PROBE_PAUSE_MS));
  }
}

/**
 * Attend que l'API réponde, 75 s au plus. Une seule attente à la fois pour toute la page.
 * `noticeAfterMs` : délai avant de le dire à l'écran.
 */
export function waitUntilAwake(health: HealthProbe, noticeAfterMs = 4_000): Promise<boolean> {
  shared ??= (async () => {
    const notice = setTimeout(() => setWaking(true), noticeAfterMs);
    try {
      return await probe(health, Date.now() + WAKE_LIMIT_MS);
    } finally {
      clearTimeout(notice);
      setWaking(false);
      shared = null;
    }
  })();
  return shared;
}
