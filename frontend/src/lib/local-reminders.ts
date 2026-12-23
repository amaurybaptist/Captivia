/**
 * Rappels en notifications locales dans l'app native (W6-06).
 *
 * L'API donne la liste exacte des rappels à venir (`GET /users/me/agenda?reminders=1` : routines,
 * prises, vaccins, rendez-vous à l'avance, rappels personnels ; reports et heures calmes compris).
 * Elle est programmée telle quelle avec `@capacitor/local-notifications` : les rappels sonnent même
 * sans réseau, à la même heure et avec le même intitulé que ceux du serveur.
 *
 * - Identifiants stables : hachage de l'identifiant du rappel, le même garde le même numéro d'une
 *   synchronisation à l'autre (remplacement, pas de doublon).
 * - Limite du système : 64 rappels en attente sur iOS, 500 alarmes par app sur Android. Quand elle
 *   est atteinte, les plus proches sont programmés, suivis d'une invitation à rouvrir l'app.
 * - Hors ligne : dernière liste connue (Preferences), propre au compte.
 * - Coupés depuis les paramètres de notifications : tout est annulé, plus rien n'est programmé.
 * - Permission demandée seulement sur demande explicite (bouton des paramètres) ou juste après une
 *   connexion quand il y a des soins à rappeler, jamais au lancement à froid.
 *
 * Plugins importés à la demande : rien dans le bundle web, aucun effet hors de l'app native.
 */
import { AgendaApiError, fetchAgenda, type AgendaReminder } from './agenda';
import { careLink } from './care-link';
import { localDayKey } from './dates';
import { getPlatform, isNative } from './platform';

/** Horizon programmé sur l'appareil. */
export const REMINDER_HORIZON_DAYS = 30;
/** Rappels en attente au plus, par système (marge sous les 500 alarmes d'Android). */
export const PENDING_LIMIT = { ios: 64, android: 450 } as const;
/**
 * Canal Android des rappels (partagé avec le push natif FCM, `ANDROID_CHANNEL_ID` côté API).
 * Visibilité PRIVÉE sur l'écran verrouillé : le titre d'un rappel peut contenir le nom d'un
 * médicament, sa dose ou le nom du vétérinaire (revue de sécurité W6-07, constat 7). La visibilité
 * d'un canal existant ne pouvant plus être modifiée par l'app, c'est un NOUVEL identifiant ;
 * l'ancien canal est supprimé à la synchronisation (pas de doublon dans les réglages).
 * iOS : rien à forcer, l'affichage des aperçus sur l'écran verrouillé est un réglage de
 * l'utilisateur (Réglages > Notifications > Afficher les aperçus).
 */
export const REMINDER_CHANNEL_ID = 'captivia-reminders-v2';
/** Ancien canal (visibilité publique), supprimé au démarrage. */
export const LEGACY_REMINDER_CHANNEL_ID = 'captivia-reminders';
/** `NotificationChannel.VISIBILITY_PRIVATE` : sur l'écran verrouillé, « contenu masqué ». */
export const REMINDER_CHANNEL_VISIBILITY = 0;
/** Marque des notifications programmées par Captivia (champ `extra.kind`). */
export const REMINDER_KIND = 'captivia-agenda';

const PREF_ENABLED = 'captivia.reminders.enabled';
const PREF_CACHE = 'captivia.reminders.cache';
const PREF_IDS = 'captivia.reminders.ids';
const PREF_ASKED = 'captivia.reminders.asked';

const MAX_ID = 0x7fffffff;
/** Numéro réservé à l'invitation à rouvrir l'app, quand la limite du système est atteinte. */
export const RENEWAL_ID = 1;
/** Numéro réservé au rappel d'essai. */
const TEST_ID = 2;

// ---------------------------------------------------------------------------
// Planification (pure)
// ---------------------------------------------------------------------------

/**
 * Identifiant de notification stable (entier 32 bits positif, exigé par Android) : FNV-1a de la clé.
 */
export function reminderId(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash % MAX_ID) + 1;
}

/**
 * Fin de la période demandée : J+31 (jour du TÉLÉPHONE). L'API compte en jours du fuseau du COMPTE :
 * la marge (écart de fuseaux ≤ 26 h) garantit que tous les rappels jusqu'à la fin de la couverture
 * annoncée (J+30 à minuit) sont dans la réponse, même en voyage.
 */
export function reminderHorizon(now: Date): string {
  return localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + REMINDER_HORIZON_DAYS + 1));
}

export interface PlannedReminder {
  id: number;
  at: Date;
  reminder: AgendaReminder;
}

/**
 * Rappels à programmer : à venir, sans doublon, du plus proche au plus lointain, au plus `limit`.
 * En cas de collision de hachage (rarissime), l'identifiant suivant libre est pris, dans l'ordre
 * chronologique.
 */
export function planReminders(
  reminders: readonly AgendaReminder[],
  { now = new Date(), limit = PENDING_LIMIT.ios }: { now?: Date; limit?: number } = {},
): PlannedReminder[] {
  const candidates = new Map<string, { at: Date; reminder: AgendaReminder }>();
  for (const reminder of reminders) {
    if (!reminder?.id || candidates.has(reminder.id)) continue;
    const at = new Date(reminder.at);
    if (!(at.getTime() > now.getTime())) continue;
    candidates.set(reminder.id, { at, reminder });
  }
  const sorted = [...candidates.values()].sort(
    (a, b) => a.at.getTime() - b.at.getTime() || (a.reminder.id < b.reminder.id ? -1 : 1),
  );
  const used = new Set<number>([RENEWAL_ID, TEST_ID]);
  return sorted.slice(0, Math.max(0, limit)).map(({ at, reminder }) => {
    let id = reminderId(reminder.id);
    while (used.has(id)) id = (id % MAX_ID) + 1;
    used.add(id);
    return { id, at, reminder };
  });
}

/** Identifiants programmés auparavant qui ne font plus partie du plan (à annuler). */
export function staleReminderIds(previous: Iterable<number>, planned: readonly { id: number }[]): number[] {
  const keep = new Set(planned.map((p) => p.id));
  return [...new Set(previous)].filter((id) => Number.isInteger(id) && !keep.has(id));
}

// ---------------------------------------------------------------------------
// Plugins (natif uniquement)
// ---------------------------------------------------------------------------

type LocalNotificationsApi = typeof import('@capacitor/local-notifications').LocalNotifications;

/**
 * Modules des plugins, à déstructurer au point d'usage : une promesse résolue avec le plugin
 * lui-même (un Proxy qui répond aussi à `then`) n'aboutit jamais, voir `platform.ts`.
 */
const importNotifications = () => import('@capacitor/local-notifications');
const importPreferences = () => import('@capacitor/preferences');

async function prefGet(key: string): Promise<string | null> {
  try {
    const { Preferences } = await importPreferences();
    return (await Preferences.get({ key })).value;
  } catch {
    return null;
  }
}

async function prefSet(key: string, value: string | null): Promise<void> {
  try {
    const { Preferences } = await importPreferences();
    if (value === null) await Preferences.remove({ key });
    else await Preferences.set({ key, value });
  } catch {
    // stockage indisponible : la prochaine synchronisation repartira de zéro
  }
}

interface ReminderCache {
  userId: string;
  savedAt: string;
  reminders: AgendaReminder[];
}

async function readCache(userId: string): Promise<AgendaReminder[] | null> {
  const raw = await prefGet(PREF_CACHE);
  if (!raw) return null;
  try {
    const cache = JSON.parse(raw) as ReminderCache;
    return cache && cache.userId === userId && Array.isArray(cache.reminders) ? cache.reminders : null;
  } catch {
    return null;
  }
}

async function readStoredIds(): Promise<number[]> {
  const raw = await prefGet(PREF_IDS);
  if (!raw) return [];
  try {
    const ids: unknown = JSON.parse(raw);
    return Array.isArray(ids) ? ids.filter((id): id is number => Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

/** Identifiants des rappels Captivia en attente sur l'appareil (marqués + mémorisés). */
async function managedPendingIds(ln: LocalNotificationsApi): Promise<number[]> {
  const ids = new Set(await readStoredIds());
  try {
    const { notifications } = await ln.getPending();
    for (const n of notifications) {
      if ((n.extra as { kind?: unknown } | undefined)?.kind === REMINDER_KIND) ids.add(n.id);
    }
  } catch {
    // liste indisponible : on s'en tient aux identifiants mémorisés
  }
  return [...ids];
}

async function cancelIds(ln: LocalNotificationsApi, ids: number[]): Promise<void> {
  if (!ids.length) return;
  await ln.cancel({ notifications: ids.map((id) => ({ id })) });
}

/** Rappels coupés par l'utilisateur sur cet appareil ? (actifs par défaut) */
export async function areLocalRemindersEnabled(): Promise<boolean> {
  return (await prefGet(PREF_ENABLED)) !== '0';
}

export type ReminderPermission = 'granted' | 'denied' | 'prompt';

export async function getReminderPermission(): Promise<ReminderPermission> {
  if (!isNative()) return 'denied';
  try {
    const { LocalNotifications } = await importNotifications();
    const { display } = await LocalNotifications.checkPermissions();
    return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}

/** Nombre de rappels Captivia actuellement programmés sur l'appareil. */
export async function countScheduledReminders(): Promise<number> {
  if (!isNative()) return 0;
  try {
    const { LocalNotifications } = await importNotifications();
    const { notifications } = await LocalNotifications.getPending();
    return notifications.filter((n) => (n.extra as { kind?: unknown } | undefined)?.kind === REMINDER_KIND).length;
  } catch {
    return 0;
  }
}

/** Annule tous les rappels Captivia programmés (rappels coupés, déconnexion). */
export async function cancelAllLocalReminders(): Promise<void> {
  if (!isNative()) return;
  try {
    const { LocalNotifications } = await importNotifications();
    await cancelIds(LocalNotifications, await managedPendingIds(LocalNotifications));
  } catch {
    // plugin indisponible : rien à annuler
  }
  await prefSet(PREF_IDS, null);
}

/** Déconnexion : annule les rappels et oublie la liste du compte. */
export async function clearLocalReminders(): Promise<void> {
  if (!isNative()) return;
  forgotten += 1;
  const forget = async () => {
    await cancelAllLocalReminders();
    await prefSet(PREF_CACHE, null);
  };
  // Tout de suite, puis après la synchronisation en route, qui était peut-être en train de programmer ;
  // celle du compte suivant attend la fin de l'effacement.
  syncChain = Promise.all([forget(), syncChain]).then(forget, forget);
  await syncChain;
}

/** Coupe (false) ou rétablit (true) les rappels sur cet appareil. Couper annule tout. */
export async function setLocalRemindersEnabled(enabled: boolean): Promise<void> {
  await prefSet(PREF_ENABLED, enabled ? '1' : '0');
  if (!enabled) await cancelAllLocalReminders();
}

export interface ReminderText {
  title: string;
  body: string;
}

export interface ReminderTexts {
  /** Titre et texte de la notification d'un rappel. */
  format: (reminder: AgendaReminder) => ReminderText;
  /** Dernière notification quand la limite du système est atteinte : rouvrir l'app pour la suite. */
  renewal: ReminderText;
  /** Nom et description du canal Android. */
  channelName: string;
  channelDescription: string;
}

export interface SyncOptions {
  token: string;
  userId: string;
  texts: ReminderTexts;
  /**
   * Autorise la demande de permission si elle n'a jamais été posée : juste après une connexion
   * (une seule fois par appareil), ou `'always'` sur action explicite (bouton des paramètres).
   */
  prompt?: false | 'once' | 'always';
  now?: Date;
}

export type SyncOutcome = 'scheduled' | 'disabled' | 'no-permission' | 'unavailable' | 'unsupported';

export interface SyncResult {
  outcome: SyncOutcome;
  /** Rappels programmés. */
  count: number;
  /** Provenance de la liste : réseau ou dernière liste connue. */
  source: 'network' | 'cache' | null;
  /** `no-permission` : soins qui auraient été rappelés (la permission mérite d'être proposée). */
  planned?: number;
  /**
   * `scheduled` depuis le réseau (W6-07) : les soins prévus AVANT cet instant sont tous programmés
   * sur l'appareil ; le serveur ne les renvoie pas en push natif (anti-doublon). Fin de l'horizon
   * de 30 jours, ou instant du dernier rappel programmé quand la limite du système est atteinte.
   * null : aucune couverture garantie (Agenda tronqué par l'API, ou sans `generatedAt`).
   * Absent (liste hors ligne) : couverture précédente inchangée côté serveur.
   */
  coveredUntil?: Date | null;
  /**
   * Avec `coveredUntil` : instant serveur de l'Agenda programmé (`generatedAt`). Le serveur ne
   * tient pour programmés que les soins dont la source n'a pas changé depuis.
   */
  coveredAsOf?: string;
}

/**
 * Fin de la couverture locale (fonction pure) : tout l'horizon si rien n'a été écarté, sinon
 * l'instant du dernier rappel programmé (un soin à cet instant précis peut alors arriver deux
 * fois, jamais être perdu).
 */
export function localCoverageEnd(planned: readonly PlannedReminder[], truncated: boolean, now: Date): Date {
  if (truncated && planned.length > 0) return planned[planned.length - 1].at;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + REMINDER_HORIZON_DAYS);
}

let syncChain: Promise<unknown> = Promise.resolve();
/** Augmente à chaque déconnexion : une synchronisation commencée avant s'arrête sans rien écrire. */
let forgotten = 0;

/**
 * (Re)programme les rappels du compte. Sans effet hors de l'app native. Les appels sont
 * sérialisés (connexion, retour au premier plan et paramètres peuvent se chevaucher).
 */
export function syncLocalReminders(options: SyncOptions): Promise<SyncResult> {
  const run = syncChain.then(
    () => doSync(options),
    () => doSync(options),
  );
  syncChain = run.catch(() => undefined);
  return run;
}

async function doSync({ token, userId, texts, prompt = false, now = new Date() }: SyncOptions): Promise<SyncResult> {
  if (!isNative()) return { outcome: 'unsupported', count: 0, source: null };
  if (!(await areLocalRemindersEnabled())) {
    await cancelAllLocalReminders();
    return { outcome: 'disabled', count: 0, source: null };
  }

  // 1. Rappels des 30 prochains jours ; hors ligne (ou serveur indisponible) : dernière liste connue.
  let reminders: AgendaReminder[] | null = null;
  let source: SyncResult['source'] = null;
  let agendaComplete = false;
  let generatedAt: string | null = null;
  const session = forgotten;
  try {
    const agenda = await fetchAgenda(token, { to: reminderHorizon(now), reminders: true });
    if (session !== forgotten) return { outcome: 'unavailable', count: 0, source: null };
    if (agenda.savedCopy) {
      // L'API n'a pas répondu : ces rappels se reprogramment, sans rien annoncer au serveur.
      reminders = (await readCache(userId)) ?? agenda.reminders ?? [];
      source = 'cache';
    } else {
      reminders = agenda.reminders ?? [];
      source = 'network';
      agendaComplete = agenda.truncated !== true;
      generatedAt = typeof agenda.generatedAt === 'string' && agenda.generatedAt ? agenda.generatedAt : null;
      await prefSet(PREF_CACHE, JSON.stringify({ userId, savedAt: now.toISOString(), reminders } satisfies ReminderCache));
    }
  } catch (err) {
    // 401/403 : session perdue ou refusée, on ne reprogramme pas une liste peut-être périmée.
    const status = err instanceof AgendaApiError ? err.status : 0;
    if (status === 0 || status >= 500 || status === 408 || status === 429) {
      reminders = await readCache(userId);
      source = reminders ? 'cache' : null;
    }
  }
  if (!reminders || session !== forgotten) return { outcome: 'unavailable', count: 0, source: null };

  // Au-delà de la limite, la dernière place invite à rouvrir l'app : la suite se programme alors.
  const limit = getPlatform() === 'android' ? PENDING_LIMIT.android : PENDING_LIMIT.ios;
  const candidates = planReminders(reminders, { now, limit: limit + 1 });
  const truncated = candidates.length > limit;
  const planned = truncated ? candidates.slice(0, limit - 1) : candidates;

  // 2. Permission : jamais demandée au lancement à froid ni sans soin à rappeler.
  const plugin = await importNotifications().catch(() => null);
  if (!plugin) return { outcome: 'unsupported', count: 0, source };
  const { LocalNotifications: ln } = plugin;
  let permission = (await ln.checkPermissions()).display;
  if (permission !== 'granted' && permission !== 'denied' && planned.length > 0) {
    const mayAsk = prompt === 'always' || (prompt === 'once' && (await prefGet(PREF_ASKED)) !== '1');
    if (mayAsk) {
      await prefSet(PREF_ASKED, '1');
      permission = (await ln.requestPermissions()).display;
    }
  }
  if (permission !== 'granted') return { outcome: 'no-permission', count: 0, source, planned: planned.length };

  // 3. Canal Android (idempotent) : contenu masqué sur l'écran verrouillé ; l'ancien canal public
  //    est supprimé (les rappels sont reprogrammés juste après sur le nouveau).
  if (getPlatform() === 'android') {
    try {
      await ln.createChannel({
        id: REMINDER_CHANNEL_ID,
        name: texts.channelName,
        description: texts.channelDescription,
        importance: 4,
        visibility: REMINDER_CHANNEL_VISIBILITY,
      });
    } catch {
      // canal par défaut
    }
    try {
      await ln.deleteChannel({ id: LEGACY_REMINDER_CHANNEL_ID });
    } catch {
      // déjà supprimé, ou jamais créé
    }
  }

  // 4. Annule les rappels qui ne sont plus au programme, puis (re)programme : un identifiant déjà
  //    en attente est remplacé (même soin, texte ou heure à jour).
  const notifications = planned.map(({ id, at, reminder }) => ({
    id,
    ...texts.format(reminder),
    schedule: { at, allowWhileIdle: true },
    channelId: REMINDER_CHANNEL_ID,
    extra: {
      kind: REMINDER_KIND,
      careType: reminder.type,
      sourceId: reminder.sourceId,
      occurrenceAt: reminder.occurrenceAt,
      animalId: reminder.animalId,
    } as Record<string, unknown>,
  }));
  if (truncated) {
    notifications.push({
      id: RENEWAL_ID,
      ...texts.renewal,
      // Une minute après le dernier rappel programmé : elle ne le recouvre pas.
      schedule: { at: new Date(planned[planned.length - 1].at.getTime() + 60_000), allowWhileIdle: true },
      channelId: REMINDER_CHANNEL_ID,
      extra: { kind: REMINDER_KIND },
    });
  }
  await cancelIds(ln, staleReminderIds(await managedPendingIds(ln), notifications));
  if (notifications.length) await ln.schedule({ notifications });
  await prefSet(PREF_IDS, JSON.stringify(notifications.map(({ id }) => id)));
  return {
    outcome: 'scheduled',
    count: planned.length,
    source,
    // Liste hors ligne : on ne sait pas ce qui a changé depuis, la couverture n'est pas annoncée.
    // Agenda tronqué par l'API (ou sans instant serveur) : rien n'est garanti, couverture nulle.
    ...(source === 'network'
      ? agendaComplete && generatedAt
        ? { coveredUntil: localCoverageEnd(planned, truncated, now), coveredAsOf: generatedAt }
        : { coveredUntil: null }
      : {}),
  };
}

/** Rappel d'essai, affiché aussitôt par le téléphone. Faux si ses notifications ne sont pas en service. */
export async function sendTestReminder({ title, body }: ReminderText): Promise<boolean> {
  if ((await getReminderPermission()) !== 'granted' || !(await areLocalRemindersEnabled())) return false;
  try {
    const { LocalNotifications } = await importNotifications();
    await LocalNotifications.schedule({
      notifications: [
        { id: TEST_ID, title, body, schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true }, channelId: REMINDER_CHANNEL_ID },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

/** La permission a-t-elle déjà été proposée sur cet appareil (explication comprise) ? */
export async function wasReminderPermissionAsked(): Promise<boolean> {
  return (await prefGet(PREF_ASKED)) === '1';
}

/** Retient que la permission a été proposée (acceptée, refusée ou « plus tard »). */
export async function markReminderPermissionAsked(): Promise<void> {
  await prefSet(PREF_ASKED, '1');
}

/**
 * Demande la permission d'afficher des notifications (rappels locaux ET push natif : une seule
 * autorisation système sur iOS comme sur Android 13+). À appeler après l'explication préalable
 * (`NotificationPrimer`) ou sur le bouton des paramètres, jamais au lancement.
 */
export async function requestReminderPermission(): Promise<ReminderPermission> {
  if (!isNative()) return 'denied';
  await markReminderPermissionAsked();
  try {
    const { LocalNotifications } = await importNotifications();
    const { display } = await LocalNotifications.requestPermissions();
    return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}

/** Page à ouvrir quand une notification programmée par Captivia est touchée (sans locale), sinon null. */
export function localReminderRoute(extra: unknown): string | null {
  if (!extra || typeof extra !== 'object') return null;
  return (extra as { kind?: unknown }).kind === REMINDER_KIND ? careLink(extra) : null;
}
