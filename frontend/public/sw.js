// Service Worker for Push Notifications (W3-03)
// Enregistré uniquement quand l'utilisateur active les notifications (Paramètres > Notifications).

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

function readPayload(event) {
  if (!event.data) return {};
  try {
    return event.data.json() || {};
  } catch {
    return { body: event.data.text() };
  }
}

// Adresse ouverte au toucher : le soin dans l'agenda, avec l'action choisie. Préfixe de langue si la
// charge utile en donne une. Miroir de src/lib/care-link.ts.
function careUrl(data, action) {
  const prefix = /^[a-z]{2}(-[A-Za-z]{2})?$/.test(data.locale || '') ? '/' + data.locale : '';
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
