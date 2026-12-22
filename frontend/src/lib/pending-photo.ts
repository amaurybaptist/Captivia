/**
 * Photo prise pendant qu'Android fermait l'app pour libérer de la mémoire (fréquent quand l'appareil
 * photo s'ouvre). L'app redémarre et reçoit la photo par `appRestoredResult`, mais ne sait plus pour
 * qui elle était : la destination est donc notée avant d'ouvrir l'appareil photo.
 *
 * 1. `rememberPhoto` avant `Camera.getPhoto`, `forgetPhoto` au retour normal ;
 * 2. au redémarrage, `NativeBridge` attend la session puis appelle `recoverPhoto`, qui n'accepte
 *    qu'une destination récente du même compte ;
 * 3. l'écran de destination reçoit la photo par `onRecoveredPhoto` (voir `usePhotoPicker`).
 */
import { animalDetailPath, isNative } from './platform';

export type PhotoTarget =
  | { kind: 'animal'; id: string }
  | { kind: 'new-animal' }
  | { kind: 'post' }
  | { kind: 'community-avatar' };

interface PendingPhoto {
  userId: string;
  target: PhotoTarget;
  at: number;
}

const KEY = 'captivia.photo.pending';
/** Au-delà, la personne est passée à autre chose : la photo n'est plus attribuée. */
export const PENDING_PHOTO_MAX_AGE_MS = 60 * 60 * 1000;

// Module déstructuré au point d'usage : un plugin ne se renvoie jamais d'une promesse (`platform.ts`).
const importPreferences = () => import('@capacitor/preferences');

export async function rememberPhoto(userId: string, target: PhotoTarget): Promise<void> {
  if (!isNative()) return;
  const { Preferences } = await importPreferences();
  const pending: PendingPhoto = { userId, target, at: Date.now() };
  await Preferences.set({ key: KEY, value: JSON.stringify(pending) });
}

export async function forgetPhoto(): Promise<void> {
  if (!isNative()) return;
  const { Preferences } = await importPreferences();
  await Preferences.remove({ key: KEY });
}

function isTarget(value: unknown): value is PhotoTarget {
  const target = value as PhotoTarget | null;
  if (target?.kind === 'animal') return typeof target.id === 'string' && target.id !== '';
  return target?.kind === 'new-animal' || target?.kind === 'post' || target?.kind === 'community-avatar';
}

function parsePending(raw: string | null): PendingPhoto | null {
  try {
    const value = JSON.parse(raw ?? 'null') as PendingPhoto | null;
    return value && typeof value.userId === 'string' && typeof value.at === 'number' && isTarget(value.target) ? value : null;
  } catch {
    return null;
  }
}

/** Écran (chemin sans locale) où la photo était attendue. */
export function photoTargetPath(target: PhotoTarget): string {
  switch (target.kind) {
    case 'animal':
      return animalDetailPath(target.id);
    case 'new-animal':
      return '/mes-animaux';
    case 'post':
      return '/communaute/nouvelle';
    case 'community-avatar':
      return '/communaute/profil';
  }
}

/** Résultat transmis par Android au redémarrage (`App.appRestoredResult`). */
export interface RestoredResult {
  pluginId: string;
  methodName: string;
  success: boolean;
  data?: { webPath?: string };
}

const sameTarget = (a: PhotoTarget, b: PhotoTarget) =>
  a.kind === b.kind && (a.kind !== 'animal' || a.id === (b as { id: string }).id);

let recovered: { userId: string; target: PhotoTarget; blob: Blob } | null = null;
const listeners = new Set<() => void>();

/**
 * Retrouve la destination de la photo rendue par Android. La note est effacée dans tous les cas.
 * @returns le chemin de l'écran à ouvrir, ou null si la photo ne doit pas être reprise.
 */
export async function recoverPhoto(result: RestoredResult, userId: string | null): Promise<string | null> {
  if (result.pluginId !== 'Camera' || result.methodName !== 'getPhoto') return null;
  const { Preferences } = await importPreferences();
  const { value } = await Preferences.get({ key: KEY });
  await Preferences.remove({ key: KEY });
  const pending = parsePending(value);
  const webPath = result.success ? result.data?.webPath : undefined;
  if (!pending || !webPath || !userId || pending.userId !== userId) return null;
  const age = Date.now() - pending.at;
  if (age < 0 || age > PENDING_PHOTO_MAX_AGE_MS) return null;
  const response = await fetch(webPath);
  if (!response.ok) return null;
  recovered = { userId, target: pending.target, blob: await response.blob() };
  listeners.forEach((notify) => notify());
  return photoTargetPath(pending.target);
}

const hasRecoveredPhoto = (userId: string, target: PhotoTarget): boolean =>
  recovered !== null && recovered.userId === userId && sameTarget(recovered.target, target);

/** Prévient, sans la consommer, qu'une photo attend cet écran (déjà là ou à venir). Renvoie l'arrêt de l'écoute. */
export function whenPhotoRecovered(userId: string, target: PhotoTarget, notify: () => void): () => void {
  const check = () => {
    if (hasRecoveredPhoto(userId, target)) notify();
  };
  listeners.add(check);
  check();
  return () => void listeners.delete(check);
}

/** Reçoit, une seule fois, la photo reprise pour cet écran et ce compte. Renvoie l'arrêt de l'écoute. */
export function onRecoveredPhoto(userId: string, target: PhotoTarget, receive: (blob: Blob) => void): () => void {
  const check = () => {
    if (!recovered || !hasRecoveredPhoto(userId, target)) return;
    const { blob } = recovered;
    recovered = null;
    receive(blob);
  };
  listeners.add(check);
  check();
  return () => void listeners.delete(check);
}

/** Déconnexion : une photo reprise n'est jamais proposée au compte suivant. */
export function dropRecoveredPhoto(): void {
  recovered = null;
}
