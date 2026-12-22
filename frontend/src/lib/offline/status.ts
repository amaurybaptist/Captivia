/** État de la connexion et âge des données affichées, partagé entre `lib/api` et le bandeau de l'app. */

export interface OfflineStatus {
  /** L'appareil se sait sans réseau. */
  offline: boolean;
  /** L'appareil a du réseau mais le service ne répond pas. */
  unreachable: boolean;
  /** Date de la plus ancienne donnée conservée affichée sur la page ; `null` si tout est à jour. */
  savedAt: number | null;
  /** Nombre d'écritures refusées faute de réseau : chaque nouvelle valeur affiche le message. */
  refusedWrites: number;
  /** La dernière était partie avant la coupure : son sort est inconnu. */
  lastWriteSent: boolean;
  /** Dernier jour (YYYY-MM-DD) connu de l'agenda conservé, s'il s'arrête avant la période affichée. */
  heldUntil: string | null;
}

const INITIAL: OfflineStatus = { offline: false, unreachable: false, savedAt: null, refusedWrites: 0, lastWriteSent: false, heldUntil: null };

let status = INITIAL;
const listeners = new Set<() => void>();

function update(patch: Partial<OfflineStatus>) {
  const next = { ...status, ...patch };
  if ((Object.keys(patch) as (keyof OfflineStatus)[]).every((key) => next[key] === status[key])) return;
  status = next;
  listeners.forEach((listener) => listener());
}

export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

const syncNetwork = () => update({ offline: isOffline() });

export function subscribeOfflineStatus(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener('online', syncNetwork);
    window.addEventListener('offline', syncNetwork);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener('online', syncNetwork);
    window.removeEventListener('offline', syncNetwork);
  };
}

export function getOfflineStatus(): OfflineStatus {
  // Personne n'écoute encore le réseau : l'état lu au premier rendu doit être le bon.
  if (listeners.size === 0 && status.offline !== isOffline()) status = { ...status, offline: isOffline() };
  return status;
}
export const getServerOfflineStatus = (): OfflineStatus => INITIAL;

/** L'API vient de répondre. */
export const noteLive = () => update({ unreachable: false, offline: isOffline() });

/** Une donnée conservée vient d'être servie à la place d'une réponse. */
export function noteServedFromStore(savedAt: number, heldUntil: string | null = null) {
  const offline = isOffline();
  update({ offline, unreachable: !offline, savedAt: status.savedAt === null ? savedAt : Math.min(status.savedAt, savedAt), heldUntil: heldUntil ?? status.heldUntil });
}

export const noteWriteRefused = (sent = false) => update({ offline: isOffline(), refusedWrites: status.refusedWrites + 1, lastWriteSent: sent });

/** Changement de page ou actualisation : l'âge affiché ne concerne que la page ouverte. */
export const resetSavedAt = () => update({ savedAt: null, heldUntil: null });

/** Tests uniquement. */
export function resetOfflineStatusForTests() {
  status = INITIAL;
  listeners.clear();
}
