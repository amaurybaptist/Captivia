// Service worker du site : notifications push, et pages lisibles sans réseau (docs/OFFLINE.md).
// L'app native n'en enregistre pas : ses pages sont dans l'app.

self.addEventListener('install', function () {
  self.skipWaiting();
});

// --- Pages hors ligne ---------------------------------------------------------------------------
// Ne sont conservés que des fichiers publics du site : HTML des pages de l'app (identique pour tout
// le monde, la session n'y est pas) et fichiers de `/_next/static`. Jamais une réponse de l'API.

// Passer à `false` et publier : les navigateurs effacent les pages conservées et n'interceptent plus rien.
const OFFLINE_ENABLED = true;
// À changer quand la forme des entrées conservées change : les caches d'une autre version sont effacés.
const CACHE_VERSION = 'v1';
const PAGE_CACHE = 'captivia-pages-' + CACHE_VERSION;
const ASSET_CACHE = 'captivia-assets-' + CACHE_VERSION;

const KEPT_PAGES = /^\/(mes-animaux|agenda|especes|species|habitat|jeu\/(habitat|dangers|qui-suis-je)|dangers|guides|depenses|parametres|hors-ligne|garde)(\/|$)/;
const KEPT_FILES = /^\/(theme-init\.js|app-launch\.js|icons\/[^/]+\.png|brand\/captivia-mark(?:-small)?\.svg|manifest-[a-z]{2}\.webmanifest)$/;
// Scripts de démarrage et symbole de marque : gardés avec chaque page, comme les fichiers qu’elle cite.
const BOOT_FILES = ['/theme-init.js?v=2', '/theme-init.js', '/app-launch.js', '/brand/captivia-mark.svg', '/brand/captivia-mark-small.svg'];
const OFFLINE_PAGE = '/hors-ligne';
const MAX_PAGES = 40;
const MAX_ASSETS = 400;
// Une page demandée d'avance n'est pas rechargée si sa copie a moins d'un jour.
const PAGE_REFRESH_MS = 86400000;
// Réseau trop lent : au-delà, la copie s'affiche.
const NAVIGATION_TIMEOUT_MS = 4000;
const SAVED_AT_HEADER = 'x-captivia-saved-at';

// Le serveur de développement recompile les mêmes adresses : rien à conserver (`/sw.js?dev`).
const offline = OFFLINE_ENABLED && typeof caches !== 'undefined' && !/[?&]dev\b/.test((self.location && self.location.search) || '');

function splitLocale(pathname) {
  const match = /^\/([a-z]{2})(?=\/|$)/.exec(pathname);
  const path = (match ? pathname.slice(3) : pathname).replace(/\/+$/, '') || '/';
  return { prefix: match ? match[0] : '', path: path };
}

function pageKey(pathname) {
  return self.location.origin + (pathname.replace(/\/+$/, '') || '/');
}

function isHtml(response) {
  return response.status === 200 && response.type !== 'opaque' && /text\/html/.test(response.headers.get('content-type') || '');
}

// Next coupe ses données entre deux scripts à une longueur fixe, parfois au milieu d'une adresse.
const FLIGHT_SEAM = /"\]\)<\/script><script[^>]*>self\.__next_f\.push\(\[1,"/g;

function assetsOf(html) {
  return Array.from(new Set(html.replace(FLIGHT_SEAM, '').match(/\/_next\/static\/[^"'\\\s<>)]+/g) || []));
}

async function keepAsset(cache, url) {
  if (await cache.match(url, { ignoreVary: true })) return;
  const response = await fetch(url);
  if (!response.ok) throw new Error('missing asset');
  await cache.put(url, response);
}

// Stockage refusé (navigation privée, cookies bloqués) ou effacé : le site marche comme sans service worker.
async function heldFile(cacheName, request) {
  try {
    return await (await caches.open(cacheName)).match(request, { ignoreVary: true });
  } catch {
    return undefined;
  }
}

async function keepFile(request, response) {
  try {
    await (await caches.open(ASSET_CACHE)).put(request, response);
  } catch {
    // Stockage plein ou refusé : le fichier sera redemandé au réseau.
  }
}

// Fichiers déjà chargés par la page ouverte, avant que le service worker ne la contrôle.
async function keepAssets(urls) {
  const cache = await caches.open(ASSET_CACHE);
  for (const url of urls) {
    if (typeof url === 'string' && url.startsWith('/_next/static/')) await keepAsset(cache, url).catch(() => undefined);
  }
}

// Au-delà du plafond, retire d'abord les plus anciens fichiers que plus aucune page conservée ne cite.
async function trimAssets() {
  const assets = await caches.open(ASSET_CACHE);
  const held = await assets.keys();
  if (held.length <= MAX_ASSETS) return;
  const pages = await caches.open(PAGE_CACHE);
  const used = new Set();
  for (const request of await pages.keys()) {
    const page = await pages.match(request, { ignoreVary: true });
    for (const url of assetsOf(await page.text())) used.add(url);
  }
  let excess = held.length - MAX_ASSETS;
  for (const request of held) {
    if (excess <= 0) return;
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/_next/') || used.has(url.pathname + url.search)) continue;
    await assets.delete(request);
    excess -= 1;
  }
}

// La réponse est recopiée : une réponse issue d'une redirection serait refusée pour une navigation.
// Ses en-têtes sont conservés, dont la politique de sécurité (CSP) de la page.
// `session` : valeur de `forgotten` quand la page a été demandée.
async function keepPage(pathname, response, session) {
  const html = await response.text();
  const headers = new Headers(response.headers);
  headers.set(SAVED_AT_HEADER, String(Date.now()));
  headers.delete('content-encoding');
  headers.delete('content-length');
  // Sans `Vary`, une nouvelle copie remplace l'ancienne au lieu de s'y ajouter.
  headers.delete('vary');
  // Un fichier manque (coupure, stockage plein) : la page resterait blanche hors ligne. L'ancienne
  // copie, complète, reste en place.
  const assets = await caches.open(ASSET_CACHE);
  await Promise.all(BOOT_FILES.concat(assetsOf(html)).map((url) => keepAsset(assets, url)));
  const pages = await caches.open(PAGE_CACHE);
  if (session !== forgotten) return;
  await pages.put(pageKey(pathname), new Response(html, { status: 200, headers: headers }));
  // Déconnexion pendant l'écriture : l'effacement est peut-être passé avant.
  if (session !== forgotten) await forgetPages();
  await trimPages(pages);
  await trimAssets();
}

const isOfflinePage = (request) => splitLocale(new URL(request.url).pathname).path === OFFLINE_PAGE;

async function trimPages(pages) {
  const requests = (await pages.keys()).filter((request) => !isOfflinePage(request));
  if (requests.length <= MAX_PAGES) return;
  const dated = await Promise.all(
    requests.map(async (request) => {
      const page = await pages.match(request);
      return { request: request, savedAt: Number(page && page.headers.get(SAVED_AT_HEADER)) || 0 };
    }),
  );
  dated.sort((a, b) => a.savedAt - b.savedAt);
  await Promise.all(dated.slice(0, dated.length - MAX_PAGES).map((entry) => pages.delete(entry.request)));
}

// Augmente à chaque fin de session : les adresses gardées citent les animaux et les espèces lus.
let forgotten = 0;

async function forgetPages() {
  const pages = await caches.open(PAGE_CACHE);
  await Promise.all((await pages.keys()).filter((request) => !isOfflinePage(request)).map((request) => pages.delete(request)));
}

const heldPage = (pathname) => heldFile(PAGE_CACHE, pageKey(pathname));

// Pages demandées d'avance par l'app (page ouverte, écrans principaux), sans gêner la navigation.
async function keepPages(paths) {
  for (const pathname of paths) {
    try {
      if (typeof pathname !== 'string' || !KEPT_PAGES.test(splitLocale(pathname).path)) continue;
      const session = forgotten;
      const held = await heldPage(pathname);
      if (held && Date.now() - Number(held.headers.get(SAVED_AT_HEADER)) < PAGE_REFRESH_MS) continue;
      // Langue de l'adresse, pas celle du navigateur : sans elle, le site renverrait vers l'autre langue.
      const language = splitLocale(pathname).prefix.slice(1) || 'fr';
      const headers = { accept: 'text/html', 'accept-language': language };
      const response = await fetch(pageKey(pathname), { credentials: 'same-origin', headers: headers });
      if (session === forgotten && isHtml(response) && !response.redirected) await keepPage(pathname, response, session);
    } catch {
      // Réseau perdu ou stockage plein : la page sera demandée à la prochaine visite.
    }
  }
}

async function navigate(event) {
  const pathname = new URL(event.request.url).pathname;
  const kept = KEPT_PAGES.test(splitLocale(pathname).path);
  const session = forgotten;
  let copied;
  const network = (async () => {
    const response = (await event.preloadResponse) || (await fetch(event.request));
    if (kept && isHtml(response) && !response.redirected) copied = keepPage(pathname, response.clone(), session);
    return response;
  })().catch(() => undefined);
  // Dès maintenant : une fois la copie affichée (réseau lent), le navigateur n'accepte plus de
  // prolonger l'événement, et la page gardée ne serait jamais remplacée par la nouvelle.
  event.waitUntil(network.then(() => copied).catch(() => undefined));

  let timer;
  const slow = new Promise((resolve) => {
    timer = setTimeout(resolve, NAVIGATION_TIMEOUT_MS, 'slow');
  });
  const first = await Promise.race([network, slow]);
  clearTimeout(timer);
  if (first && first !== 'slow' && ![502, 503, 504].includes(first.status)) return first;
  const held = kept ? await heldPage(pathname) : undefined;
  if (held) return held;
  const late = first === 'slow' ? await network : first;
  if (late) return late;

  const { prefix } = splitLocale(pathname);
  if (!(await heldPage(prefix + OFFLINE_PAGE))) return Response.error();
  const from = new URL(event.request.url);
  return Response.redirect(prefix + OFFLINE_PAGE + '?from=' + encodeURIComponent(from.pathname + from.search), 302);
}

// Le nom d'un fichier de `/_next/static` change avec son contenu : la copie est toujours bonne.
async function immutableAsset(event) {
  const held = await heldFile(ASSET_CACHE, event.request);
  if (held) return held;
  const response = await fetch(event.request);
  if (response.ok && response.type === 'basic') event.waitUntil(keepFile(event.request, response.clone()));
  return response;
}

// Fichiers à nom fixe : la copie tout de suite, sa mise à jour derrière. Les scripts de démarrage
// bloquent l'affichage : attendre un réseau qui ne répond pas laisserait la page blanche.
async function siteFile(event) {
  const network = fetch(event.request).then((response) => {
    if (response.ok && response.type === 'basic') event.waitUntil(keepFile(event.request, response.clone()));
    return response;
  });
  event.waitUntil(network.catch(() => undefined));
  return (await heldFile(ASSET_CACHE, event.request)) || network;
}

self.addEventListener('activate', function (event) {
  event.waitUntil(
    (async () => {
      try {
        const current = offline ? [PAGE_CACHE, ASSET_CACHE] : [];
        const names = await caches.keys();
        await Promise.all(
          names.filter((name) => name.startsWith('captivia-') && !current.includes(name)).map((name) => caches.delete(name)),
        );
      } catch {
        // Stockage refusé : rien n'y est gardé.
      }
      const preload = self.registration.navigationPreload;
      if (preload) await (offline ? preload.enable() : preload.disable()).catch(() => undefined);
      await self.clients.claim();
    })(),
  );
});

if (offline) {
  self.addEventListener('fetch', function (event) {
    const request = event.request;
    const url = new URL(request.url);
    // L'API (autre origine), les écritures et les flux internes de Next (RSC) passent sans être vus.
    if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('range')) return;
    if (request.mode === 'navigate') {
      if (!url.pathname.startsWith('/api/')) event.respondWith(navigate(event));
    } else if (url.pathname.startsWith('/_next/static/')) {
      event.respondWith(immutableAsset(event));
    } else if (KEPT_FILES.test(url.pathname)) {
      event.respondWith(siteFile(event));
    }
  });

  self.addEventListener('message', function (event) {
    const data = event.data || {};
    if (data.type === 'captivia:forget-pages') {
      forgotten += 1;
      event.waitUntil(forgetPages().catch(() => undefined));
      return;
    }
    if (data.type !== 'captivia:keep-pages') return;
    if (Array.isArray(data.pages)) event.waitUntil(keepPages(data.pages.slice(0, 10)));
    if (Array.isArray(data.assets)) event.waitUntil(keepAssets(data.assets.slice(0, 200)));
  });
}

// --- Notifications push (W3-03) -------------------------------------------------------------------

function readPayload(event) {
  if (!event.data) return {};
  try {
    return event.data.json() || {};
  } catch {
    return { body: event.data.text() };
  }
}

// Adresse ouverte au toucher : la publication de la communauté, les gardes (mot de la personne qui
// garde), sinon le soin dans l'agenda, avec l'action choisie. Préfixe de langue si la
// charge utile en donne une. Miroir de src/lib/care-link.ts.
function careUrl(data, action) {
  const prefix = /^[a-z]{2}(-[A-Za-z]{2})?$/.test(data.locale || '') ? '/' + data.locale : '';
  if (typeof data.communityPostId === 'string' && data.communityPostId) {
    return prefix + '/communaute/publication/' + encodeURIComponent(data.communityPostId);
  }
  if (typeof data.communityMessageFrom === 'string' && data.communityMessageFrom) {
    return prefix + '/communaute/messages/' + encodeURIComponent(data.communityMessageFrom);
  }
  if (typeof data.clinicalAnimalId === 'string' && data.clinicalAnimalId) return prefix + '/mes-animaux/' + encodeURIComponent(data.clinicalAnimalId) + '#historique-medical';
  if (typeof data.careShareId === 'string' && data.careShareId) return prefix + '/mes-animaux/garde';
  const params = new URLSearchParams();
  if (data.eventId) params.set('soin', data.eventId);
  if (data.careType && data.sourceId && data.occurrenceAt) {
    params.set('soinType', data.careType);
    params.set('source', data.sourceId);
    params.set('heure', data.occurrenceAt);
  }
  if (params.toString() && ACTIONS[action]) params.set('action', action);
  const query = params.toString();
  return prefix + '/agenda' + (query ? '?' + query : '');
}

// Actions proposées sur la notification d'un soin que l'on coche. Un rendez-vous et un vaccin
// s'annoncent des jours à l'avance, et un vaccin se note au carnet : ils s'ouvrent, sans bouton. Le
// service worker n'a pas les textes de l'app.
const CHECKABLE = ['routine', 'medication', 'reminder'];
const ACTIONS = {
  done: { fr: 'Fait', de: 'Erledigt', en: 'Done', es: 'Hecho', it: 'Fatto', pt: 'Feito' },
  snooze: { fr: 'Plus tard', de: 'Später', en: 'Later', es: 'Más tarde', it: 'Più tardi', pt: 'Mais tarde' },
};
function careActions(data) {
  if (!data.eventId || !data.sourceId || CHECKABLE.indexOf(data.careType) < 0) return [];
  return Object.keys(ACTIONS).map(function (action) {
    return { action: action, title: ACTIONS[action][data.locale] || ACTIONS[action].fr };
  });
}

self.addEventListener('push', function (event) {
  const payload = readPayload(event);

  const title = payload.title || 'Captivia';
  const data = payload.data || {};
  const options = {
    body: payload.body || 'Notification',
    icon: payload.icon || '/icons/icon-192.png',
    badge: '/badge.png',
    data: data,
    actions: careActions(data),
  };
  // Un même rappel reçu deux fois remplace la notification précédente au lieu de s'empiler.
  if (data.eventId) options.tag = String(data.eventId);
  else if (typeof data.visitNoticeId === 'string') options.tag = 'visit-' + data.visitNoticeId;

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();

  const url = careUrl(event.notification.data || {}, event.action);

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (windowClients) {
        // Réutilise un onglet Captivia déjà ouvert plutôt que d'en ouvrir un nouveau.
        for (const client of windowClients) {
          if ('focus' in client && 'navigate' in client) {
            return client.focus().then(function () {
              return client.navigate(url);
            });
          }
        }
        return self.clients.openWindow(url);
      })
      .catch(function () {
        return self.clients.openWindow(url);
      }),
  );
});
