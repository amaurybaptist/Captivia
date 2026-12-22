import type { AgendaReminder } from '../agenda';

// --- Plugins mockés -----------------------------------------------------------
type Pending = { id: number; title?: string; extra?: Record<string, unknown> };
const ln = {
  pending: [] as Pending[],
  permission: 'granted' as string,
  afterRequest: 'granted' as string,
  checkPermissions: jest.fn(async () => ({ display: ln.permission })),
  requestPermissions: jest.fn(async () => {
    ln.permission = ln.afterRequest;
    return { display: ln.permission };
  }),
  getPending: jest.fn(async () => ({ notifications: ln.pending.map((n) => ({ ...n })) })),
  cancel: jest.fn(async ({ notifications }: { notifications: { id: number }[] }) => {
    const ids = new Set(notifications.map((n) => n.id));
    ln.pending = ln.pending.filter((n) => !ids.has(n.id));
  }),
  schedule: jest.fn(async ({ notifications }: { notifications: Pending[] }) => {
    for (const n of notifications) {
      ln.pending = ln.pending.filter((p) => p.id !== n.id);
      ln.pending.push(n);
    }
    return { notifications: notifications.map((n) => ({ id: n.id })) };
  }),
  createChannel: jest.fn(async () => undefined),
  deleteChannel: jest.fn(async () => undefined),
};
jest.mock('@capacitor/local-notifications', () => ({ LocalNotifications: ln }));

const prefs = new Map<string, string>();
jest.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: prefs.has(key) ? prefs.get(key)! : null }),
    set: async ({ key, value }: { key: string; value: string }) => void prefs.set(key, value),
    remove: async ({ key }: { key: string }) => void prefs.delete(key),
  },
}));

const mockIsNative = jest.fn(() => true);
const mockPlatform = jest.fn(() => 'ios');
jest.mock('../platform', () => ({
  isNative: () => mockIsNative(),
  getPlatform: () => mockPlatform(),
}));

const mockFetchAgenda = jest.fn();
jest.mock('../agenda', () => {
  const actual = jest.requireActual('../agenda');
  return { ...actual, fetchAgenda: (...args: unknown[]) => mockFetchAgenda(...args) };
});

import { AgendaApiError } from '../agenda';
import {
  LEGACY_REMINDER_CHANNEL_ID,
  PENDING_LIMIT,
  REMINDER_CHANNEL_ID,
  REMINDER_KIND,
  RENEWAL_ID,
  areLocalRemindersEnabled,
  cancelAllLocalReminders,
  clearLocalReminders,
  countScheduledReminders,
  getReminderPermission,
  localCoverageEnd,
  markReminderPermissionAsked,
  planReminders,
  requestReminderPermission,
  wasReminderPermissionAsked,
  localReminderRoute,
  reminderHorizon,
  reminderId,
  sendTestReminder,
  setLocalRemindersEnabled,
  staleReminderIds,
  syncLocalReminders,
  type ReminderTexts,
} from '../local-reminders';

// --- Données ------------------------------------------------------------------
const NOW = new Date(2026, 9, 3, 12, 0, 0); // 3 oct. 2026, 12:00 locale
const GENERATED_AT = '2026-10-03T10:00:00.000Z';

function reminder({ when = new Date(2026, 9, 4, 8, 0, 0), ...over }: Partial<AgendaReminder> & { when?: Date } = {}): AgendaReminder {
  const sourceId = over.sourceId ?? 'r1';
  const type = over.type ?? 'routine';
  return {
    id: `${type}:${sourceId}:${when.toISOString()}`,
    at: when.toISOString(),
    type,
    sourceId,
    occurrenceAt: when.toISOString(),
    animalId: 'a1',
    animalName: 'Kaa',
    title: 'Nourrissage',
    ...over,
  };
}

/** n rappels à partir de demain 00:00, un par heure. */
const hourly = (n: number): AgendaReminder[] =>
  Array.from({ length: n }, (_, i) => reminder({ sourceId: 'h', when: new Date(2026, 9, 4, i, 0, 0) }));

const agenda = (reminders: AgendaReminder[], over = {}) => ({ items: [], reminders, truncated: false, generatedAt: GENERATED_AT, ...over });

const texts: ReminderTexts = {
  format: (r) => ({ title: r.title, body: r.animalName }),
  renewal: { title: 'La suite de vos rappels', body: 'Ouvrez Captivia' },
  channelName: 'Rappels de soins',
  channelDescription: 'desc',
};

const sync = (extra: Partial<Parameters<typeof syncLocalReminders>[0]> = {}) =>
  syncLocalReminders({ token: 'jwt', userId: 'u1', texts, now: NOW, ...extra });

beforeEach(() => {
  ln.pending = [];
  ln.permission = 'granted';
  ln.afterRequest = 'granted';
  prefs.clear();
  jest.clearAllMocks();
  mockIsNative.mockReturnValue(true);
  mockPlatform.mockReturnValue('ios');
});

// --- Fonctions pures ----------------------------------------------------------
describe('reminderId', () => {
  it('est stable, entier positif sur 31 bits', () => {
    const key = 'routine:r1:2026-10-04T06:00:00.000Z';
    expect(reminderId(key)).toBe(reminderId(key));
    for (const k of ['', 'a', key, 'x'.repeat(500)]) {
      const id = reminderId(k);
      expect(Number.isInteger(id)).toBe(true);
      expect(id).toBeGreaterThan(0);
      expect(id).toBeLessThanOrEqual(0x7fffffff);
    }
  });

  it('distingue des soins différents', () => {
    const ids = new Set(hourly(500).map((r) => reminderId(r.id)));
    expect(ids.size).toBe(500);
  });
});

describe('planReminders', () => {
  it('garde les rappels à venir, triés par heure de rappel', () => {
    // Reporté : l'heure du rappel (`at`) compte, pas celle du soin.
    const snoozed = reminder({ sourceId: 'a', when: new Date(2026, 9, 3, 11), at: new Date(2026, 9, 3, 12, 30).toISOString() });
    const later = reminder({ sourceId: 'b', when: new Date(2026, 9, 6, 8) });
    // Rendez-vous : rappelé la veille, l'heure du soin reste celle de la visite.
    const visit = reminder({ type: 'vet_appointment', sourceId: 'v', when: new Date(2026, 9, 7, 9), at: new Date(2026, 9, 6, 9).toISOString() });
    const past = reminder({ sourceId: 'f', when: new Date(2026, 9, 3, 11, 59) });
    const plan = planReminders([later, visit, past, snoozed], { now: NOW });
    expect(plan.map((p) => p.reminder.id)).toEqual([snoozed.id, later.id, visit.id]);
    expect(plan[0]).toMatchObject({ id: reminderId(snoozed.id), at: new Date(2026, 9, 3, 12, 30) });
  });

  it('dédoublonne, ignore un rappel sans identifiant ou à la date illisible', () => {
    const a = reminder({ sourceId: 'a' });
    const plan = planReminders([a, { ...a, title: 'autre' }, reminder({ id: '' }), reminder({ id: 'x', at: 'n/a' })], { now: NOW });
    expect(plan.map((p) => p.reminder.title)).toEqual(['Nourrissage']);
  });

  it('respecte la limite en gardant les plus proches, jamais négative', () => {
    const plan = planReminders(hourly(100).reverse(), { now: NOW });
    expect(plan).toHaveLength(64);
    expect(plan[63].at).toEqual(new Date(2026, 9, 4, 63, 0, 0));
    expect(planReminders(hourly(10), { now: NOW, limit: 3 })).toHaveLength(3);
    expect(planReminders(hourly(10), { now: NOW, limit: -1 })).toHaveLength(0);
  });

  it('identifiants uniques même en cas de collision de hachage', () => {
    // Deux clés dont le FNV-1a (mod 2^31 − 1) coïncide.
    const k1 = 'routine:r9468:2026-10-05T08:00:00.000Z';
    const k2 = 'routine:r210262:2026-10-05T08:00:00.000Z';
    expect(reminderId(k1)).toBe(reminderId(k2));
    const plan = planReminders([reminder({ id: k2, when: new Date(2026, 9, 5, 9) }), reminder({ id: k1, when: new Date(2026, 9, 5, 8) })], { now: NOW });
    expect(plan.map((p) => p.id)).toEqual([reminderId(k1), reminderId(k1) + 1]);
  });
});

describe('staleReminderIds', () => {
  it('liste les anciens identifiants absents du nouveau plan, sans doublon', () => {
    const plan = planReminders(hourly(2), { now: NOW });
    expect(staleReminderIds([plan[0].id, 7, 7, 8], plan)).toEqual([7, 8]);
    expect(staleReminderIds([], plan)).toEqual([]);
  });
});

describe('localReminderRoute', () => {
  it('ouvre le soin dans l’agenda pour les seules notifications Captivia', () => {
    const at = '2026-10-04T06:00:00.000Z';
    const url = localReminderRoute({ kind: REMINDER_KIND, careType: 'routine', sourceId: 'r1', occurrenceAt: at })!;
    expect(url.startsWith('/agenda?')).toBe(true);
    expect(Object.fromEntries(new URLSearchParams(url.split('?')[1]))).toMatchObject({ soinType: 'routine', source: 'r1', heure: at });
    expect(localReminderRoute({ kind: REMINDER_KIND })).toBe('/agenda');
    for (const extra of [{ kind: 'autre', sourceId: 'r1' }, null, 'x']) expect(localReminderRoute(extra)).toBeNull();
  });
});

// --- Synchronisation (plugins mockés) -------------------------------------------
describe('syncLocalReminders', () => {
  it('programme les rappels du serveur avec des identifiants stables', async () => {
    const list = [
      reminder({ sourceId: 'a' }),
      reminder({ sourceId: 'b', type: 'medication', animalId: 'a2', animalName: 'Moka', title: 'Enrofloxacine', when: new Date(2026, 9, 4, 20) }),
    ];
    mockFetchAgenda.mockResolvedValue(agenda(list));
    const res = await sync();
    // W6-07 : tout l'horizon est programmé → couvert jusqu'au 2 nov. 0 h (fin du 30e jour), avec
    // l'instant serveur de l'Agenda programmé.
    expect(res).toEqual({
      outcome: 'scheduled',
      count: 2,
      source: 'network',
      coveredUntil: new Date(2026, 10, 2),
      coveredAsOf: GENERATED_AT,
    });
    // Jusqu'à J+31 (jours du téléphone) : marge pour un compte dans un autre fuseau.
    expect(reminderHorizon(NOW)).toBe('2026-11-03');
    expect(mockFetchAgenda).toHaveBeenCalledWith('jwt', { to: '2026-11-03', reminders: true });
    const scheduled = ln.schedule.mock.calls[0][0].notifications;
    expect(scheduled.map((n: Pending) => n.id)).toEqual(list.map((r) => reminderId(r.id)));
    expect(scheduled[1]).toMatchObject({
      title: 'Enrofloxacine',
      body: 'Moka',
      channelId: REMINDER_CHANNEL_ID,
      extra: { kind: REMINDER_KIND, careType: 'medication', sourceId: 'b', animalId: 'a2', occurrenceAt: list[1].occurrenceAt },
      schedule: { at: new Date(2026, 9, 4, 20), allowWhileIdle: true },
    });

    // Deuxième passage : mêmes identifiants, aucun doublon en attente.
    await sync();
    expect(ln.pending).toHaveLength(2);
    expect(ln.schedule.mock.calls[1][0].notifications.map((n: Pending) => n.id)).toEqual(
      scheduled.map((n: Pending) => n.id),
    );
    expect(ln.cancel).not.toHaveBeenCalled();
  });

  it('annule les rappels qui ne sont plus au programme, sans toucher aux autres notifications', async () => {
    const a = reminder({ sourceId: 'a' });
    const b = reminder({ sourceId: 'b' });
    mockFetchAgenda.mockResolvedValueOnce(agenda([a, b]));
    await sync();
    ln.pending.push({ id: 42, extra: { kind: 'autre' } });
    mockFetchAgenda.mockResolvedValueOnce(agenda([a]));
    await sync();
    expect(ln.cancel).toHaveBeenCalledWith({ notifications: [{ id: reminderId(b.id) }] });
    expect(ln.pending.map((n) => n.id).sort()).toEqual([42, reminderId(a.id)].sort());
  });

  it('annule aussi un rappel marqué Captivia inconnu de la liste mémorisée', async () => {
    ln.pending.push({ id: 5, extra: { kind: REMINDER_KIND } });
    mockFetchAgenda.mockResolvedValue(agenda([]));
    const res = await sync();
    expect(res.count).toBe(0);
    expect(ln.cancel).toHaveBeenCalledWith({ notifications: [{ id: 5 }] });
    expect(ln.schedule).not.toHaveBeenCalled();
  });

  it('iOS : 63 rappels puis une invitation à rouvrir l’app, jamais plus de 64 en attente', async () => {
    mockFetchAgenda.mockResolvedValue(agenda(hourly(200)));
    const res = await sync();
    expect(res.count).toBe(63);
    const scheduled = ln.schedule.mock.calls[0][0].notifications;
    expect(scheduled).toHaveLength(PENDING_LIMIT.ios);
    const last = scheduled[62].schedule.at as Date;
    expect(last).toEqual(new Date(2026, 9, 4, 62));
    expect(scheduled[63]).toMatchObject({ id: RENEWAL_ID, title: 'La suite de vos rappels', schedule: { at: new Date(last.getTime() + 60_000) } });
    // W6-07 : couverture locale arrêtée au dernier rappel programmé (le serveur envoie la suite).
    expect(res.coveredUntil).toEqual(last);
  });

  it('exactement 64 rappels : tous programmés, sans invitation', async () => {
    mockFetchAgenda.mockResolvedValue(agenda(hourly(64)));
    expect(await sync()).toMatchObject({ count: 64, coveredUntil: new Date(2026, 10, 2) });
    expect(ln.pending.some((n) => n.id === RENEWAL_ID)).toBe(false);
  });

  it('Android : la limite d’iOS ne s’applique pas', async () => {
    mockPlatform.mockReturnValue('android');
    mockFetchAgenda.mockResolvedValue(agenda(hourly(200)));
    expect((await sync()).count).toBe(200);
    mockFetchAgenda.mockResolvedValue(agenda(hourly(600)));
    expect((await sync()).count).toBe(PENDING_LIMIT.android - 1);
    expect(ln.pending).toHaveLength(PENDING_LIMIT.android);
  });

  it('l’invitation à rouvrir l’app disparaît dès que tout tient', async () => {
    mockFetchAgenda.mockResolvedValueOnce(agenda(hourly(200)));
    await sync();
    mockFetchAgenda.mockResolvedValueOnce(agenda(hourly(2)));
    await sync();
    expect(ln.pending).toHaveLength(2);
    expect(ln.pending.some((n) => n.id === RENEWAL_ID)).toBe(false);
  });

  it('W6-07 : Agenda tronqué par l’API ou sans instant serveur : couverture nulle (rien n’est garanti)', async () => {
    mockFetchAgenda.mockResolvedValueOnce(agenda([reminder({ sourceId: 'a' })], { truncated: true }));
    const truncated = await sync();
    expect(truncated.count).toBe(1);
    expect(truncated.coveredUntil).toBeNull();
    expect(truncated).not.toHaveProperty('coveredAsOf');
    mockFetchAgenda.mockResolvedValueOnce(agenda([reminder({ sourceId: 'a' })], { generatedAt: undefined }));
    expect((await sync()).coveredUntil).toBeNull();
  });

  it('W6-07 : couverture locale non annoncée hors ligne ; soins à rappeler comptés sans permission', async () => {
    mockFetchAgenda.mockResolvedValueOnce(agenda([reminder({ sourceId: 'a' })]));
    await sync();
    mockFetchAgenda.mockRejectedValueOnce(new AgendaApiError('network', 0));
    const offline = await sync();
    expect(offline.source).toBe('cache');
    expect(offline).not.toHaveProperty('coveredUntil');

    ln.permission = 'prompt';
    mockFetchAgenda.mockResolvedValueOnce(agenda([reminder({ sourceId: 'a' }), reminder({ sourceId: 'b' })]));
    expect(await sync()).toEqual({ outcome: 'no-permission', count: 0, source: 'network', planned: 2 });
  });

  it('W6-07 : requestReminderPermission demande l’autorisation et la retient comme proposée', async () => {
    ln.permission = 'prompt';
    ln.afterRequest = 'granted';
    expect(await wasReminderPermissionAsked()).toBe(false);
    expect(await requestReminderPermission()).toBe('granted');
    expect(ln.requestPermissions).toHaveBeenCalledTimes(1);
    expect(await wasReminderPermissionAsked()).toBe(true);
    // « Plus tard » : retenu sans rien demander.
    prefs.clear();
    await markReminderPermissionAsked();
    expect(await wasReminderPermissionAsked()).toBe(true);
    mockIsNative.mockReturnValue(false);
    expect(await requestReminderPermission()).toBe('denied');
  });

  it('localCoverageEnd : horizon complet ou dernier rappel programmé', () => {
    const plan = planReminders(hourly(3), { now: NOW });
    expect(localCoverageEnd(plan, false, NOW)).toEqual(new Date(2026, 10, 2));
    expect(localCoverageEnd(plan, true, NOW)).toEqual(plan[2].at);
    expect(localCoverageEnd([], true, NOW)).toEqual(new Date(2026, 10, 2));
  });

  it('hors ligne : reprend la dernière liste connue du même compte', async () => {
    const a = reminder({ sourceId: 'a' });
    mockFetchAgenda.mockResolvedValueOnce(agenda([a]));
    await sync();
    mockFetchAgenda.mockRejectedValueOnce(new AgendaApiError('network', 0));
    const res = await sync();
    expect(res).toEqual({ outcome: 'scheduled', count: 1, source: 'cache' });

    mockFetchAgenda.mockRejectedValueOnce(new AgendaApiError('HTTP 503', 503));
    expect((await sync()).source).toBe('cache');

    mockFetchAgenda.mockRejectedValueOnce(new AgendaApiError('network', 0));
    expect(await sync({ userId: 'u2' })).toEqual({ outcome: 'unavailable', count: 0, source: null });
  });

  it('hors ligne : les soins passés de la liste mémorisée ne sont plus programmés', async () => {
    mockFetchAgenda.mockResolvedValueOnce(agenda(hourly(5)));
    await sync();
    mockFetchAgenda.mockRejectedValueOnce(new AgendaApiError('network', 0));
    const res = await sync({ now: new Date(2026, 9, 4, 2, 30) });
    expect(res.count).toBe(2);
  });

  it('session refusée (401) : ne reprogramme rien', async () => {
    mockFetchAgenda.mockResolvedValueOnce(agenda([reminder()]));
    await sync();
    jest.clearAllMocks();
    mockFetchAgenda.mockRejectedValueOnce(new AgendaApiError('HTTP 401', 401));
    expect((await sync()).outcome).toBe('unavailable');
    expect(ln.schedule).not.toHaveBeenCalled();
    expect(ln.cancel).not.toHaveBeenCalled();
  });

  it('rappels coupés : tout est annulé et rien n’est programmé', async () => {
    mockFetchAgenda.mockResolvedValue(agenda(hourly(3)));
    await sync();
    expect(await countScheduledReminders()).toBe(3);
    await setLocalRemindersEnabled(false);
    expect(await areLocalRemindersEnabled()).toBe(false);
    expect(ln.pending).toHaveLength(0);
    ln.schedule.mockClear();
    expect(await sync()).toEqual({ outcome: 'disabled', count: 0, source: null });
    expect(ln.schedule).not.toHaveBeenCalled();
    expect(mockFetchAgenda).toHaveBeenCalledTimes(1);

    await setLocalRemindersEnabled(true);
    expect((await sync()).count).toBe(3);
  });

  describe('permission', () => {
    beforeEach(() => {
      ln.permission = 'prompt';
      mockFetchAgenda.mockResolvedValue(agenda([reminder()]));
    });

    it("n'est jamais demandée sans autorisation explicite (lancement à froid, retour au premier plan)", async () => {
      expect((await sync()).outcome).toBe('no-permission');
      expect(ln.requestPermissions).not.toHaveBeenCalled();
      expect(ln.schedule).not.toHaveBeenCalled();
    });

    it('après une connexion : demandée une seule fois par appareil', async () => {
      expect((await sync({ prompt: 'once' })).outcome).toBe('scheduled');
      expect(ln.requestPermissions).toHaveBeenCalledTimes(1);

      ln.permission = 'prompt';
      ln.afterRequest = 'denied';
      expect((await sync({ prompt: 'once' })).outcome).toBe('no-permission');
      expect(ln.requestPermissions).toHaveBeenCalledTimes(1);
    });

    it('sur action explicite : demandée à nouveau', async () => {
      ln.afterRequest = 'denied';
      await sync({ prompt: 'once' });
      ln.permission = 'prompt-with-rationale';
      ln.afterRequest = 'granted';
      expect((await sync({ prompt: 'always' })).outcome).toBe('scheduled');
      expect(ln.requestPermissions).toHaveBeenCalledTimes(2);
    });

    it('jamais demandée quand il n’y a rien à rappeler', async () => {
      mockFetchAgenda.mockResolvedValue(agenda([reminder({ when: new Date(2026, 9, 3, 8) })]));
      await sync({ prompt: 'always' });
      expect(ln.requestPermissions).not.toHaveBeenCalled();
    });

    it('refusée dans les réglages : jamais redemandée', async () => {
      ln.permission = 'denied';
      expect((await sync({ prompt: 'always' })).outcome).toBe('no-permission');
      expect(ln.requestPermissions).not.toHaveBeenCalled();
      expect(await getReminderPermission()).toBe('denied');
    });
  });

  it('Android : canal des rappels en visibilité PRIVÉE (écran verrouillé), ancien canal public supprimé', async () => {
    mockPlatform.mockReturnValue('android');
    mockFetchAgenda.mockResolvedValue(agenda([reminder()]));
    await sync();
    expect(REMINDER_CHANNEL_ID).toBe('captivia-reminders-v2');
    expect(ln.createChannel).toHaveBeenCalledWith(
      expect.objectContaining({ id: REMINDER_CHANNEL_ID, name: 'Rappels de soins', importance: 4, visibility: 0 }),
    );
    expect(ln.deleteChannel).toHaveBeenCalledWith({ id: LEGACY_REMINDER_CHANNEL_ID });
    expect(LEGACY_REMINDER_CHANNEL_ID).toBe('captivia-reminders');
    // Les rappels sont (re)programmés sur le nouveau canal, après la suppression de l'ancien.
    expect(ln.schedule.mock.calls[0][0].notifications[0].channelId).toBe(REMINDER_CHANNEL_ID);
    expect(ln.deleteChannel.mock.invocationCallOrder[0]).toBeLessThan(ln.schedule.mock.invocationCallOrder[0]);
  });

  it('Android : un échec de suppression de l’ancien canal n’empêche pas la programmation', async () => {
    mockPlatform.mockReturnValue('android');
    ln.deleteChannel.mockRejectedValueOnce(new Error('absent'));
    mockFetchAgenda.mockResolvedValue(agenda([reminder()]));
    expect((await sync()).outcome).toBe('scheduled');
  });

  it('iOS : aucun canal (aperçus sur l’écran verrouillé gérés par l’utilisateur)', async () => {
    mockFetchAgenda.mockResolvedValue(agenda([reminder()]));
    await sync();
    expect(ln.createChannel).not.toHaveBeenCalled();
    expect(ln.deleteChannel).not.toHaveBeenCalled();
  });

  it('sur le web : aucun effet', async () => {
    mockIsNative.mockReturnValue(false);
    expect(await sync()).toEqual({ outcome: 'unsupported', count: 0, source: null });
    await clearLocalReminders();
    await cancelAllLocalReminders();
    expect(mockFetchAgenda).not.toHaveBeenCalled();
    expect(ln.getPending).not.toHaveBeenCalled();
    expect(await getReminderPermission()).toBe('denied');
    expect(await countScheduledReminders()).toBe(0);
  });

  it('déconnexion : annule les rappels et oublie la liste du compte', async () => {
    mockFetchAgenda.mockResolvedValueOnce(agenda(hourly(2)));
    await sync();
    await clearLocalReminders();
    expect(ln.pending).toHaveLength(0);
    mockFetchAgenda.mockRejectedValueOnce(new AgendaApiError('network', 0));
    expect((await sync()).outcome).toBe('unavailable');
  });

  it('copie de l’appareil (API muette) : rappels reprogrammés, aucune couverture annoncée', async () => {
    mockFetchAgenda.mockResolvedValueOnce(agenda(hourly(2)));
    expect((await sync()).coveredUntil).toBeTruthy();
    mockFetchAgenda.mockResolvedValueOnce({ ...agenda(hourly(1)), savedCopy: true });
    const result = await sync();
    expect(result).toMatchObject({ outcome: 'scheduled', source: 'cache', count: 2 });
    expect(result).not.toHaveProperty('coveredUntil');
  });

  it('déconnexion pendant une synchronisation : rien n’est programmé ni retenu', async () => {
    let release: (v: unknown) => void = () => undefined;
    mockFetchAgenda.mockImplementationOnce(() => new Promise((r) => (release = r)));
    const running = sync();
    await new Promise((r) => setTimeout(r, 0));
    const cleared = clearLocalReminders();
    release(agenda(hourly(3)));
    expect((await running).outcome).toBe('unavailable');
    await cleared;
    expect(ln.pending).toHaveLength(0);
    mockFetchAgenda.mockRejectedValueOnce(new AgendaApiError('network', 0));
    expect((await sync()).outcome).toBe('unavailable');
  });

  it('rappel d’essai : seulement si les notifications sont en service', async () => {
    const text = { title: 'Rappel d’essai', body: 'Tout fonctionne' };
    expect(await sendTestReminder(text)).toBe(true);
    const [test] = ln.schedule.mock.calls[0][0].notifications;
    expect(test).toMatchObject({ ...text, channelId: REMINDER_CHANNEL_ID });
    // Ni pris pour un soin, ni compté parmi les rappels programmés.
    expect(localReminderRoute(test.extra)).toBeNull();
    expect(await countScheduledReminders()).toBe(0);

    ln.permission = 'denied';
    expect(await sendTestReminder(text)).toBe(false);
    ln.permission = 'granted';
    await setLocalRemindersEnabled(false);
    expect(await sendTestReminder(text)).toBe(false);
    expect(ln.schedule).toHaveBeenCalledTimes(1);
  });

  it('sérialise les synchronisations concurrentes', async () => {
    let release: (v: unknown) => void = () => undefined;
    mockFetchAgenda.mockImplementationOnce(() => new Promise((r) => (release = r)));
    mockFetchAgenda.mockResolvedValueOnce(agenda(hourly(1)));
    const first = sync();
    const second = sync();
    await new Promise((r) => setTimeout(r, 0));
    expect(mockFetchAgenda).toHaveBeenCalledTimes(1);
    release(agenda(hourly(3)));
    expect((await first).count).toBe(3);
    expect((await second).count).toBe(1);
    expect(ln.pending).toHaveLength(1);
  });
});
