/**
 * Service worker du site (public/sw.js), partagé par les notifications et la lecture hors ligne.
 * Jamais dans l'app native, dont les pages sont embarquées.
 */
import { IS_MOBILE_BUILD, isNative } from './platform';

/** En développement, il ne traite que les notifications : conserver des pages gênerait la recompilation. */
export const SERVICE_WORKER_URL = process.env.NODE_ENV === 'development' ? '/sw.js?dev' : '/sw.js';

const supported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !IS_MOBILE_BUILD && !isNative();

export function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: '/' });
}

/** Fin de session : les rappels déjà affichés nomment les animaux et les soins du compte. */
export async function closeNotifications(): Promise<void> {
  if (!supported()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    (await registration?.getNotifications?.())?.forEach((notification) => notification.close());
  } catch {
    // Service worker refusé par le navigateur : aucune notification à fermer.
  }
}

/** Écrans principaux, toujours lisibles hors ligne une fois l'app ouverte. */
const CORE_PAGES = ['/mes-animaux', '/agenda', '/especes', '/hors-ligne'];

/** Fichiers déjà chargés par la page, dont les sections chargées à la demande, absentes de son HTML. */
function loadedAssets(): string[] {
  const prefix = `${window.location.origin}/_next/static/`;
  return performance
    .getEntriesByType('resource')
    .filter((entry) => entry.name.startsWith(prefix))
    .map((entry) => entry.name.slice(window.location.origin.length));
}

/** Demande au service worker de garder la page ouverte et les écrans principaux. */
export async function keepPagesOffline(pathname: string): Promise<void> {
  if (!supported() || process.env.NODE_ENV === 'development') return;
  // Économiseur de données : ne garder que ce qui se charge de toute façon.
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const prefix = /^\/(?:en|es|de|it|pt)(?=\/|$)/.exec(pathname)?.[0] ?? '';
  try {
    await registerServiceWorker();
    const { active } = await navigator.serviceWorker.ready;
    active?.postMessage({
      type: 'captivia:keep-pages',
      assets: loadedAssets(),
      pages: connection?.saveData ? [`${prefix}/hors-ligne`] : [pathname, ...CORE_PAGES.map((page) => prefix + page)],
    });
  } catch {
    // Navigation privée ou stockage bloqué : l'app fonctionne en ligne.
  }
}
