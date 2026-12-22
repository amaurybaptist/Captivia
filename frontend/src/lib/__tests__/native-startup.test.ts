/**
 * Démarrage dans l'app Android avec le VRAI `registerPlugin` de @capacitor/core : les plugins y sont
 * des Proxys qui répondent à toute propriété, `then` compris. Les autres tests natifs remplacent les
 * plugins par des objets simples et ne peuvent pas voir une promesse résolue avec un plugin.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import {
  installAndroidBridge,
  nativeBridgeSource,
  pluginHeaders,
  type BridgeOptions,
  type NativeCall,
} from '../../../e2e/support/android-bridge';

type NativeWindow = Window & { Capacitor?: Record<string, unknown>; __nativeCalls: NativeCall[] };
const win = window as unknown as NativeWindow;

function startAndroid(options: BridgeOptions = {}) {
  jest.resetModules();
  sessionStorage.clear();
  localStorage.clear();
  installAndroidBridge(options);
  win.Capacitor = { DEBUG: false, isLoggingEnabled: false, Plugins: {} };
  // Le vrai pont JavaScript du paquet Android, évalué comme le fait la WebView.
  new Function(nativeBridgeSource())();
  win.Capacitor!.PluginHeaders = pluginHeaders();
}

const calls = (name: string) => win.__nativeCalls.filter((c) => `${c.pluginId}.${c.methodName}` === name);

const within = <T>(promise: Promise<T>, ms = 1500): Promise<T | 'bloqué'> =>
  Promise.race([promise, new Promise<'bloqué'>((resolve) => setTimeout(() => resolve('bloqué'), ms))]);

const agenda = {
  items: [
    {
      id: 'vaccination:v1:2099-01-02',
      date: '2099-01-02T08:00:00.000Z',
      day: '2099-01-02',
      allDay: true,
      type: 'vaccination',
      animalId: 'a1',
      animalName: 'Mochi',
      title: 'Rage',
      detail: null,
      status: 'pending',
      sourceId: 'v1',
    },
  ],
  generatedAt: '2099-01-01T00:00:00.000Z',
};
const texts = { format: () => ({ title: 'Mochi', body: 'Rage' }), channelName: 'Rappels', channelDescription: 'Soins' };

describe('démarrage de l’app Android (pont réel)', () => {
  const realEnv = process.env;
  beforeEach(() => {
    process.env = { ...realEnv };
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => agenda }) as Response);
  });
  afterEach(() => {
    process.env = realEnv;
    jest.useRealTimers();
  });

  it('restaure la session depuis Preferences sans rester bloqué', async () => {
    startAndroid({ preferences: { token: 'jeton', user: '{"id":"u1"}' } });
    const { tokenStorage, isNative } = await import('../platform');
    expect(isNative()).toBe(true);
    expect(await within(tokenStorage.hydrate(['token', 'user']))).toBeUndefined();
    expect(localStorage.getItem('token')).toBe('jeton');
    expect(localStorage.getItem('user')).toBe('{"id":"u1"}');
  });

  it('écrit et efface réellement la session dans Preferences', async () => {
    startAndroid();
    const { tokenStorage } = await import('../platform');
    tokenStorage.setItem('token', 'neuf');
    await new Promise((resolve) => setTimeout(resolve, 20));
    tokenStorage.removeItem('token');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls('Preferences.set')).toEqual([expect.objectContaining({ options: { key: 'token', value: 'neuf' } })]);
    expect(calls('Preferences.remove')).toHaveLength(1);
  });

  it('pont muet : démarre avec localStorage au bout du délai de garde', async () => {
    startAndroid({ replies: { 'Preferences.get': { silent: true } } });
    const { tokenStorage, HYDRATE_TIMEOUT_MS } = await import('../platform');
    localStorage.setItem('token', 'miroir');
    expect(HYDRATE_TIMEOUT_MS).toBeLessThanOrEqual(2_000);
    expect(await within(tokenStorage.hydrate(['token']), HYDRATE_TIMEOUT_MS + 500)).toBeUndefined();
    expect(localStorage.getItem('token')).toBe('miroir');
  });

  it('programme les rappels, enregistre le push et configure les achats', async () => {
    process.env.NEXT_PUBLIC_NATIVE_PUSH = '1';
    process.env.NEXT_PUBLIC_REVENUECAT_ANDROID_KEY = 'goog_test';
    startAndroid({ replies: { 'Purchases.getOfferings': { current: null } } });
    const { syncLocalReminders, getReminderPermission, countScheduledReminders } = await import('../local-reminders');
    const { unregisterNativePush, registerNativePush } = await import('../native-push');
    const { loadPaywall } = await import('../purchases');

    expect(await within(getReminderPermission())).toBe('granted');
    const now = new Date('2099-01-01T00:00:00Z');
    expect(await within(syncLocalReminders({ token: 't', userId: 'u1', texts, now }))).toMatchObject({ outcome: 'scheduled', count: 1 });
    expect(calls('LocalNotifications.schedule')).toHaveLength(1);
    expect(await within(countScheduledReminders())).toBe(1);

    void registerNativePush({ authToken: 't', locale: 'fr' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(calls('PushNotifications.register')).toHaveLength(1);
    expect(await within(loadPaywall({ id: 'u1' }))).toEqual({ status: 'ready', plans: [] });
    expect(calls('Purchases.configure')).toHaveLength(1);
    void unregisterNativePush(null);
  });
});

describe('lecture native tardive', () => {
  afterEach(() => jest.useRealTimers());

  /** Preferences répond après le délai de garde. */
  async function lateStart(preferences: Record<string, string>) {
    startAndroid({ preferences });
    const bridge = (window as unknown as { androidBridge: { postMessage: (raw: string) => void } }).androidBridge;
    const direct = bridge.postMessage;
    bridge.postMessage = (raw) => void setTimeout(() => direct(raw), 2_300);
    return import('../platform');
  }

  it('retrouve quand même la session et prévient l’appelant', async () => {
    const { tokenStorage } = await lateStart({ refreshToken: 'invité' });
    const onLate = jest.fn();
    await tokenStorage.hydrate(['refreshToken'], onLate);
    expect(localStorage.getItem('refreshToken')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(onLate).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('refreshToken')).toBe('invité');
  });

  it('laisse intacte la session déjà affichée, dont le renouvellement est peut-être en cours', async () => {
    const { tokenStorage } = await lateStart({ token: 'n', refreshToken: 'n' });
    localStorage.setItem('token', 'local');
    localStorage.setItem('refreshToken', 'local');
    const onLate = jest.fn();
    await tokenStorage.hydrate(['token', 'refreshToken'], onLate);
    await tokenStorage.settled();
    expect(onLate).not.toHaveBeenCalled();
    expect(localStorage.getItem('refreshToken')).toBe('local');
  });

  it('settled : attend la lecture en retard', async () => {
    const { tokenStorage } = await lateStart({ token: 'invité' });
    await tokenStorage.hydrate(['token']);
    expect(localStorage.getItem('token')).toBeNull();
    await tokenStorage.settled();
    expect(localStorage.getItem('token')).toBe('invité');
  });

  it('ne remplace pas une session ouverte entre-temps', async () => {
    const { tokenStorage } = await lateStart({ token: 'ancien' });
    const onLate = jest.fn();
    await tokenStorage.hydrate(['token'], onLate);
    tokenStorage.setItem('token', 'nouveau');
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(onLate).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('nouveau');
  });
});

it('aucun module ne résout une promesse avec un plugin Capacitor', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === '__tests__' ? [] : files(full);
      return /\.tsx?$/.test(entry.name) ? [full] : [];
    });
  const offenders = files(path.join(process.cwd(), 'src')).filter((file) =>
    /import\(['"]@(capacitor|revenuecat)\/[^)]*\)\s*\.then\(\s*\(?\s*(\w+)\s*\)?\s*=>\s*\2\.\w+\s*[,)]/.test(readFileSync(file, 'utf8')),
  );
  expect(offenders).toEqual([]);
});
