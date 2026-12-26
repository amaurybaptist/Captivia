/**
 * Push natif dans l'app (W6-07) : Firebase Cloud Messaging sur Android, APNs relayé par FCM sur iOS.
 *
 * - Le jeton FCM de l'installation est envoyé à l'API (`POST /users/me/device-tokens`) avec la
 *   plateforme, la langue et la fin de la couverture des rappels locaux (W6-06) : le serveur ne
 *   renvoie pas en push un soin déjà programmé sur le téléphone.
 * - Jamais de demande de permission ici : l'autorisation est celle des notifications locales
 *   (une seule autorisation système), demandée après une explication (`NotificationPrimer`) ou
 *   depuis les paramètres. Sans autorisation, rien n'est enregistré.
 * - Rafraîchissement : FCM peut changer le jeton (événement `registration` spontané) ; le nouveau
 *   est renvoyé avec `previousToken`. L'app réenregistre aussi le jeton à chaque synchronisation
 *   (lancement, retour au premier plan), ce qui tient `lastSeenAt` à jour côté serveur.
 * - Déconnexion (y compris forcée : session expirée ou révoquée, hors ligne), rappels coupés sur
 *   l'appareil : le jeton est retiré du compte (best effort) ET invalidé auprès de FCM / APNs
 *   (`PushNotifications.unregister()`) : même si le serveur n'a pas pu être joint, FCM répondra
 *   UNREGISTERED au prochain envoi et le serveur purgera la ligne. Un `register()` ultérieur
 *   (reconnexion, rappels réactivés) obtient un nouveau jeton.
 * - Notification touchée : `pushNotificationRoute` donne la page à ouvrir (le soin dans l'agenda).
 *
 * Plugin importé à la demande : rien dans le bundle web, aucun effet hors de l'app native.
 */
import { authFetch } from './api';
import { careLink } from './care-link';
import { API_URL } from './config';
import type { SyncResult } from './local-reminders';
import { animalDetailPath, communityConversationPath, communityPostPath, getPlatform, isNative, tokenStorage } from './platform';

/** Marque des notifications distantes Captivia (`data.kind`, posée par l'API). */
export const NATIVE_PUSH_KIND = 'captivia-push';
/** Jeton FCM enregistré pour cette installation (Preferences + miroir localStorage). */
export const PUSH_TOKEN_KEY = 'captivia.push.token';
/** Délai maximal d'obtention du jeton auprès de FCM / APNs. */
export const REGISTRATION_TIMEOUT_MS = 15_000;

const DEVICE_TOKENS_URL = () => `${API_URL}/users/me/device-tokens`;

/**
 * Push natif compilé dans l'app : `NEXT_PUBLIC_NATIVE_PUSH=1` au build mobile, seulement quand les
 * projets natifs contiennent la configuration Firebase (`google-services.json`,
 * `GoogleService-Info.plist` + `AppDelegate`, docs/MOBILE.md § 7.3). Sans elle,
 * `PushNotifications.register()` n'est jamais appelé : sur Android, il ferait planter l'app
 * (Firebase non initialisé). Les rappels locaux fonctionnent dans tous les cas.
 */
export function isNativePushBuild(): boolean {
  return process.env.NEXT_PUBLIC_NATIVE_PUSH === '1';
}

type PushApi = typeof import('@capacitor/push-notifications').PushNotifications;
/** Module à déstructurer au point d'usage, jamais le plugin lui-même (voir `platform.ts`). */
const importPush = () => import('@capacitor/push-notifications');

export interface PushSession {
  /** Jeton d'accès de l'API. */
  authToken: string;
  /** Langue de l'app (notifications rédigées dans cette langue côté serveur). */
  locale: string;
  /** Fin de la couverture locale ; null : aucune ; absent : inchangée côté serveur. */
  coveredUntil?: Date | null;
  /** Avec `coveredUntil` : instant serveur de l'Agenda programmé (`generatedAt`). */
  coveredAsOf?: string;
}

export type PushRegisterOutcome = 'registered' | 'unsupported' | 'no-permission' | 'error';

/** Session courante : le rafraîchissement spontané du jeton l'utilise pour le renvoyer. */
let session: PushSession | null = null;
let listeners: Promise<void> | null = null;
let waiter: { resolve: (token: string) => void; reject: (error: unknown) => void } | null = null;
let chain: Promise<unknown> = Promise.resolve();

/** Jeton FCM enregistré sur cette installation (lecture synchrone : corps de `/auth/logout`). */
export function currentNativePushToken(): string | null {
  try {
    return tokenStorage.getItem(PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
}

function rememberToken(token: string | null): void {
  try {
    if (token) tokenStorage.setItem(PUSH_TOKEN_KEY, token);
    else tokenStorage.removeItem(PUSH_TOKEN_KEY);
  } catch {
    // stockage indisponible : le serveur purgera l'ancien jeton (UNREGISTERED) le moment venu
  }
}

async function postToken(token: string, current: PushSession): Promise<boolean> {
  const platform = getPlatform();
  if (platform === 'web') return false;
  const previous = currentNativePushToken();
  const body: Record<string, unknown> = { token, platform, locale: current.locale };
  if (current.coveredUntil !== undefined) {
    body.localRemindersUntil = current.coveredUntil ? current.coveredUntil.toISOString() : null;
    // Sans état des soins, le serveur ne retient aucune couverture (il ne peut pas savoir quels
    // soins ont été programmés) : anti-perte plutôt qu'anti-doublon.
    if (current.coveredUntil && current.coveredAsOf) body.localRemindersAsOf = current.coveredAsOf;
  }
  if (previous && previous !== token) body.previousToken = previous;
  try {
    const res = await authFetch(DEVICE_TOKENS_URL(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${current.authToken}` },
      body: JSON.stringify(body),
    }, { quiet: true });
    if (!res.ok) return false;
    rememberToken(token);
    return true;
  } catch {
    return false;
  }
}

function ensureListeners(push: PushApi): Promise<void> {
  listeners ??= (async () => {
    await push.addListener('registration', ({ value }) => {
      if (waiter) {
        waiter.resolve(value);
        waiter = null;
      } else if (session && value) {
        // Jeton renouvelé par FCM en cours de route : on le transmet aussitôt.
        void postToken(value, session);
      }
    });
    await push.addListener('registrationError', ({ error }) => {
      waiter?.reject(new Error(error));
      waiter = null;
    });
  })().catch((error: unknown) => {
    listeners = null;
    throw error;
  });
  return listeners;
}

function obtainToken(push: PushApi): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      waiter = null;
      reject(new Error('push registration timeout'));
    }, REGISTRATION_TIMEOUT_MS);
    waiter = {
      resolve: (token) => {
        clearTimeout(timer);
        resolve(token);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    };
    push.register().catch((error: unknown) => waiter?.reject(error));
  });
}

async function doRegister(next: PushSession): Promise<PushRegisterOutcome> {
  if (!isNative() || getPlatform() === 'web' || !isNativePushBuild()) return 'unsupported';
  const plugin = await importPush().catch(() => null);
  if (!plugin) return 'unsupported';
  const { PushNotifications: push } = plugin;
  try {
    const { receive } = await push.checkPermissions();
    if (receive !== 'granted') return 'no-permission';
    session = next;
    await ensureListeners(push);
    const token = await obtainToken(push);
    return (await postToken(token, next)) ? 'registered' : 'error';
  } catch {
    // Plugin non synchronisé, Firebase absent (google-services.json / GoogleService-Info.plist),
    // réseau : les rappels locaux continuent de fonctionner.
    return 'error';
  }
}

/**
 * Enregistre cette installation pour le push du compte connecté (sans jamais demander la
 * permission). Appels sérialisés (lancement, premier plan et paramètres peuvent se chevaucher).
 */
export function registerNativePush(next: PushSession): Promise<PushRegisterOutcome> {
  const run = chain.then(
    () => doRegister(next),
    () => doRegister(next),
  );
  chain = run.catch(() => undefined);
  return run;
}

/**
 * Invalide le jeton de l'installation auprès de FCM / APNs (`unregister()` du plugin), après une
 * éventuelle inscription en cours (file `chain`). Seulement dans un build avec push natif
 * (sans Firebase, le plugin n'est jamais sollicité). N'échoue jamais.
 */
function unregisterPlugin(): Promise<void> {
  if (!isNative() || getPlatform() === 'web' || !isNativePushBuild()) return Promise.resolve();
  const run = chain.then(
    () => doUnregisterPlugin(),
    () => doUnregisterPlugin(),
  );
  chain = run.catch(() => undefined);
  return run;
}

async function doUnregisterPlugin(): Promise<void> {
  try {
    const { PushNotifications } = await importPush();
    await PushNotifications.unregister();
  } catch {
    // plugin absent ou jeton déjà invalidé
  }
}

/**
 * Retire le jeton de cette installation du compte (rappels coupés, déconnexion) et l'oublie.
 * `authToken` null : session déjà perdue (déconnexion forcée), pas d'appel serveur. Dans tous les
 * cas le jeton est invalidé auprès de FCM / APNs (`unregister()`), ce qui fait purger la ligne
 * côté serveur au prochain envoi (UNREGISTERED) si le DELETE n'a pas abouti (hors ligne).
 * N'échoue jamais.
 */
export async function unregisterNativePush(authToken: string | null): Promise<void> {
  session = null;
  const token = currentNativePushToken();
  rememberToken(null);
  if (token && isNative() && authToken) {
    try {
      await authFetch(
        DEVICE_TOKENS_URL(),
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ token }),
        },
        // Pendant une déconnexion : ni rafraîchissement ni événement de déconnexion en cascade.
        { logoutOn401: false, quiet: true },
      );
    } catch {
      // hors ligne : l'invalidation ci-dessous fera répondre UNREGISTERED à FCM, et le serveur
      // supprimera la ligne au prochain envoi
    }
  }
  await unregisterPlugin();
}

/** Session terminée sans appel serveur possible : plus de renvoi spontané du jeton. */
export function forgetNativePushSession(): void {
  session = null;
}

/**
 * Suite d'une synchronisation des rappels locaux : enregistre le push quand les rappels sont
 * actifs et autorisés, le retire s'ils sont coupés ou si la permission a été retirée.
 */
export async function syncNativePush(result: SyncResult, current: Omit<PushSession, 'coveredUntil'>): Promise<void> {
  if (!isNative()) return;
  if (result.outcome === 'scheduled') {
    await registerNativePush({
      ...current,
      // null transmis tel quel (aucune couverture garantie) ; absent : inchangée côté serveur.
      ...(result.coveredUntil !== undefined
        ? {
            coveredUntil: result.coveredUntil,
            ...(result.coveredAsOf ? { coveredAsOf: result.coveredAsOf } : {}),
          }
        : {}),
    });
  } else if (result.outcome === 'disabled' || result.outcome === 'no-permission') {
    await unregisterNativePush(current.authToken);
  }
}

/**
 * Page à ouvrir quand une notification distante Captivia est touchée (chemin sans locale) : la
 * publication de la communauté, les gardes, le soin dans l'agenda, ou l'agenda. null pour une notification
 * étrangère.
 */
export function pushNotificationRoute(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const { kind, communityPostId, communityMessageFrom, careShareId, clinicalAnimalId } = data as Partial<Record<'kind' | 'communityPostId' | 'communityMessageFrom' | 'careShareId' | 'clinicalAnimalId', unknown>>;
  if (kind !== NATIVE_PUSH_KIND) return null;
  if (typeof communityPostId === 'string' && communityPostId) return communityPostPath(communityPostId);
  if (typeof communityMessageFrom === 'string' && communityMessageFrom) return communityConversationPath(communityMessageFrom);
  if (typeof clinicalAnimalId === 'string' && clinicalAnimalId) return animalDetailPath(clinicalAnimalId) + '#historique-medical';
  if (typeof careShareId === 'string' && careShareId) return '/mes-animaux/garde';
  return careLink(data);
}

/** Tests uniquement : remet l'état du module à zéro. */
export function __resetNativePushForTests(): void {
  session = null;
  listeners = null;
  waiter = null;
  chain = Promise.resolve();
}
