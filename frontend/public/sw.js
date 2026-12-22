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

const KEPT_PAGES = /^\/(mes-animaux|agenda|especes|species|habitat|guides|parametres|hors-ligne)(\/|$)/;
const KEPT_FILES = /^\/(theme-init\.js|app-launch\.js|icons\/[^/]+\.png|manifest-[a-z]{2}\.webmanifest)$/;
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

function assetsOf(html) {
  return Array.from(new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) || []));
}

async function keepAsset(cache, url) {
  if (await cache.match(url, { ignoreVary: true })) return;
  const response = await fetch(url);
  if (response.ok) await cache.put(url, response);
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
async function keepPage(pathname, response) {
  const html = await response.text();
  const headers = new Headers(response.headers);
  headers.set(SAVED_AT_HEADER, String(Date.now()));
  headers.delete('content-encoding');
  headers.delete('content-length');
  const assets = await caches.open(ASSET_CACHE);
  await Promise.all(assetsOf(html).map((url) => keepAsset(assets, url).catch(() => undefined)));
  const pages = await caches.open(PAGE_CACHE);
  const key = pageKey(pathname);
  await pages.delete(key, { ignoreVary: true });
  await pages.put(key, new Response(html, { status: 200, headers: headers }));
  const keys = (await pages.keys()).filter((request) => splitLocale(new URL(request.url).pathname).path !== OFFLINE_PAGE);
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_PAGES)).map((request) => pages.delete(request)));
  await trimAssets();
}

async function heldPage(pathname) {
  const pages = await caches.open(PAGE_CACHE);
  return pages.match(pageKey(pathname), { ignoreVary: true });
}

// Pages demandées d'avance par l'app (page ouverte, écrans principaux), sans gêner la navigation.
async function keepPages(paths) {
  for (const pathname of paths) {
    try {
      if (typeof pathname !== 'string' || !KEPT_PAGES.test(splitLocale(pathname).path)) continue;
      const held = await heldPage(pathname);
      if (held && Date.now() - Number(held.headers.get(SAVED_AT_HEADER)) < PAGE_REFRESH_MS) continue;
      // Langue de l'adresse, pas celle du navigateur : sans elle, le site renverrait vers l'autre langue.
      const language = splitLocale(pathname).prefix.slice(1) || 'fr';
      const headers = { accept: 'text/html', 'accept-language': language };
      const response = await fetch(pageKey(pathname), { credentials: 'same-origin', headers: headers });
      if (isHtml(response) && !response.redirected) await keepPage(pathname, response);
    } catch {
      // Réseau perdu ou stockage plein : la page sera demandée à la prochaine visite.
    }
  }
}

async function navigate(event) {
  const pathname = new URL(event.request.url).pathname;
  const kept = KEPT_PAGES.test(splitLocale(pathname).path);
  const network = (async () => {
    const response = (await event.preloadResponse) || (await fetch(event.request));
    if (kept && isHtml(response) && !response.redirected) {
      const copy = response.clone();
      event.waitUntil(keepPage(pathname, copy).catch(() => undefined));
    }
    return response;
  })().catch(() => undefined);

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
async function immutableAsset(request) {
  const cache = await caches.open(ASSET_CACHE);
  const held = await cache.match(request, { ignoreVary: true });
  if (held) return held;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') await cache.put(request, response.clone()).catch(() => undefined);
  return response;
}

// Fichiers à nom fixe : réseau d'abord, copie sinon.
async function siteFile(request) {
  const cache = await caches.open(ASSET_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') await cache.put(request, response.clone()).catch(() => undefined);
    return response;
  } catch (error) {
    const held = await cache.match(request, { ignoreVary: true });
    if (held) return held;
    throw error;
  }
}

self.addEventListener('activate', function (event) {
  event.waitUntil(
    (async () => {
      if (typeof caches !== 'undefined') {
        const current = offline ? [PAGE_CACHE, ASSET_CACHE] : [];
        const names = await caches.keys();
        await Promise.all(
          names.filter((name) => name.startsWith('captivia-') && !current.includes(name)).map((name) => caches.delete(name)),
        );
      }
      if (offline && self.registration.navigationPreload) await self.registration.navigationPreload.enable();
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
      event.respondWith(immutableAsset(request));
    } else if (KEPT_FILES.test(url.pathname)) {
      event.respondWith(siteFile(request));
    }
  });

  self.addEventListener('message', function (event) {
    const data = event.data || {};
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

// URL ouverte au clic : préfixe de locale si fourni dans la charge utile (data.locale,
// ex. "fr", "pt"), sinon sans préfixe ; fiche de l'animal si animalId est présent.
function targetUrl(data) {
  const prefix = /^[a-z]{2}(-[A-Za-z]{2})?$/.test((data && data.locale) || '') ? '/' + data.locale : '';
  return data && data.animalId
    ? prefix + '/mes-animaux/' + encodeURIComponent(data.animalId)
    : prefix + '/mes-animaux';
}

self.addEventListener('push', function (event) {
  const payload = readPayload(event);

  const title = payload.title || 'Captivia';
  const options = {
    body: payload.body || 'Notification',
    icon: payload.icon || '/icons/icon-192.png',
    badge: '/badge.png',
    data: payload.data || {},
  };
  // Un même rappel reçu deux fois remplace la notification précédente au lieu de s'empiler.
  if (payload.data && payload.data.eventId) options.tag = String(payload.data.eventId);

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();

  const url = targetUrl(event.notification.data || {});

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
