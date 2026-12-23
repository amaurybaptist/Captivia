import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Pont Android simulé, pour vérifier l'app native sans téléphone (Jest et Playwright). Tout ce qui
 * est JavaScript est le vrai code de Capacitor : `native-bridge.js` du paquet Android, et la liste
 * des méthodes de chaque plugin lue dans ses sources Java, comme `JSExport` la produit au lancement.
 * Seules les réponses du téléphone sont simulées (`installAndroidBridge`).
 */
const ROOT = path.join(__dirname, '..', '..', 'node_modules');
const PLUGINS: Record<string, string> = {
  App: '@capacitor/app',
  Camera: '@capacitor/camera',
  Filesystem: '@capacitor/filesystem',
  LocalNotifications: '@capacitor/local-notifications',
  Preferences: '@capacitor/preferences',
  Purchases: '@revenuecat/purchases-capacitor',
  PushNotifications: '@capacitor/push-notifications',
  Share: '@capacitor/share',
  StatusBar: '@capacitor/status-bar',
};

export interface PluginHeader {
  name: string;
  methods: Array<{ name: string; rtype?: string }>;
}

function nativeSources(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return nativeSources(full);
    return /Plugin\.(java|kt)$/.test(entry.name) ? [readFileSync(full, 'utf8')] : [];
  });
}

/** Méthodes `@PluginMethod` d'une source Java ou Kotlin, avec leur type de retour. */
function pluginMethods(source: string): PluginHeader['methods'] {
  const pattern = /@PluginMethod(?:\(([^)]*)\))?\s+(?:@\w+(?:\([^)]*\))?\s+)*(?:public\s+)?(?:void|fun)\s+(\w+)\s*\(/g;
  return [...source.matchAll(pattern)].map(([, args = '', name]) => {
    if (/RETURN_NONE/.test(args)) return { name };
    return { name, rtype: /RETURN_CALLBACK/.test(args) ? 'callback' : 'promise' };
  });
}

/** `Capacitor.PluginHeaders` d'un projet Android où tous les plugins sont synchronisés. */
export function pluginHeaders(): PluginHeader[] {
  const base = pluginMethods(
    readFileSync(path.join(ROOT, '@capacitor/android/capacitor/src/main/java/com/getcapacitor/Plugin.java'), 'utf8'),
  );
  const sources = [
    ...Object.entries(PLUGINS).map(([name, pkg]) => [name, path.join(ROOT, pkg, 'android', 'src', 'main')]),
    // Plugin du projet lui-même (thème des barres du système).
    ['Appearance', path.join(ROOT, '..', 'mobile', 'android', 'app', 'src', 'main', 'java')],
  ];
  return sources.map(([name, dir]) => {
    const own = nativeSources(dir).flatMap(pluginMethods);
    const names = new Set(own.map((method) => method.name));
    return { name, methods: [...own, ...base.filter((method) => !names.has(method.name))] };
  });
}

export const nativeBridgeSource = () =>
  readFileSync(path.join(ROOT, '@capacitor/android/capacitor/src/main/assets/native-bridge.js'), 'utf8');

export interface NativeCall {
  pluginId: string;
  methodName: string;
  options: Record<string, unknown>;
}

export interface BridgeOptions {
  /** Contenu initial de Preferences (conservé d'une page à l'autre pendant l'exécution). */
  preferences?: Record<string, string>;
  /** Réponses par `Plugin.methode` ; `{ error }` rejette l'appel, `{ silent: true }` ne répond jamais. */
  replies?: Record<string, unknown>;
}

/**
 * Exécutée dans la page avant tout autre script : autonome (sérialisée par Playwright). Les appels
 * reçus sont consignés dans `window.__nativeCalls`, les événements se déclenchent avec
 * `window.__fireNative(plugin, événement, données)`.
 */
export function installAndroidBridge({ preferences = {}, replies = {} }: BridgeOptions): void {
  type Message = NativeCall & { callbackId: string; type?: string };
  const win = window as unknown as {
    androidBridge: { postMessage: (raw: string) => void };
    Capacitor?: { fromNative: (result: unknown) => void };
    __nativeCalls: NativeCall[];
    __fireNative: (plugin: string, event: string, data: unknown) => number;
  };
  const STORE = '__android.preferences';
  const readStore = () => JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as Record<string, string> | null;
  if (!readStore()) sessionStorage.setItem(STORE, JSON.stringify(preferences));
  const listeners: Array<{ plugin: string; event: string; callbackId: string }> = [];
  let pending: Array<{ id: number }> = [];

  const answer = ({ pluginId, methodName, options, callbackId }: Message): unknown => {
    const call = `${pluginId}.${methodName}`;
    if (call in replies) return replies[call];
    const store = readStore() ?? {};
    const key = String(options.key);
    switch (call) {
      case 'Preferences.get':
        return { value: key in store ? store[key] : null };
      case 'Preferences.set':
      case 'Preferences.remove':
        if (methodName === 'set') store[key] = String(options.value);
        else delete store[key];
        sessionStorage.setItem(STORE, JSON.stringify(store));
        return {};
      case 'LocalNotifications.getPending':
        return { notifications: pending };
      case 'LocalNotifications.schedule':
        pending = options.notifications as typeof pending;
        return { notifications: pending.map(({ id }) => ({ id })) };
      case 'LocalNotifications.cancel': {
        const ids = (options.notifications as typeof pending).map(({ id }) => id);
        pending = pending.filter(({ id }) => !ids.includes(id));
        return {};
      }
      case 'LocalNotifications.checkPermissions':
      case 'LocalNotifications.requestPermissions':
        return { display: 'granted' };
      case 'PushNotifications.checkPermissions':
        return { receive: 'granted' };
      case 'Filesystem.writeFile':
        return { uri: `file:///data/user/0/app.captivia/cache/${String(options.path)}` };
      case 'Share.share':
        return { activityType: 'com.android.test' };
      case 'Purchases.isConfigured':
        return { isConfigured: false };
      default:
        if (methodName === 'addListener') listeners.push({ plugin: pluginId, event: String(options.eventName), callbackId });
        return {};
    }
  };

  win.__nativeCalls = [];
  win.androidBridge = {
    postMessage(raw) {
      const message = JSON.parse(raw) as Message;
      if (message.type || message.pluginId === 'Console') return;
      win.__nativeCalls.push({ pluginId: message.pluginId, methodName: message.methodName, options: message.options });
      const data = answer(message) as { error?: string; silent?: boolean };
      if (data.silent || message.methodName === 'addListener') return;
      const { callbackId, pluginId, methodName } = message;
      const result = data.error ? { success: false, error: { message: data.error } } : { success: true, data };
      setTimeout(() => win.Capacitor?.fromNative({ callbackId, pluginId, methodName, save: false, ...result }), 1);
    },
  };
  win.__fireNative = (plugin, event, data) => {
    const targets = listeners.filter((l) => l.plugin === plugin && l.event === event);
    for (const { callbackId } of targets) {
      win.Capacitor?.fromNative({ callbackId, pluginId: plugin, methodName: 'addListener', save: true, success: true, data });
    }
    return targets.length;
  };
}

/** Script complet à injecter en tête de page, dans l'ordre d'Android : globales, pont, plugins. */
export function androidBridgeScript(options: BridgeOptions = {}): string {
  return [
    `(${installAndroidBridge.toString()})(${JSON.stringify(options)});`,
    'window.Capacitor = { DEBUG: false, isLoggingEnabled: false, Plugins: {} };',
    `window.WEBVIEW_SERVER_URL = window.location.origin;`,
    nativeBridgeSource(),
    `window.Capacitor.PluginHeaders = ${JSON.stringify(pluginHeaders())};`,
  ].join('\n');
}
