/**
 * Service worker Web Push (public/sw.js) : exécuté dans un contexte simulé.
 * Vérifie l'affichage de la notification et l'URL localisée ouverte au clic.
 */
import fs from 'fs';
import path from 'path';
import { careLink } from '../care-link';

type Listener = (event: unknown) => void;

const SW_SOURCE = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'public', 'sw.js'), 'utf8');

function loadServiceWorker() {
  const listeners: Record<string, Listener> = {};
  const showNotification = jest.fn().mockResolvedValue(undefined);
  const openWindow = jest.fn().mockResolvedValue(undefined);
  const matchAll = jest.fn().mockResolvedValue([]);
  const self = {
    addEventListener: (type: string, fn: Listener) => {
      listeners[type] = fn;
    },
    registration: { showNotification },
    clients: { openWindow, matchAll, claim: jest.fn() },
    skipWaiting: jest.fn(),
  };
  new Function('self', SW_SOURCE)(self);
  return { listeners, showNotification, openWindow, matchAll };
}

const pushEvent = (payload: unknown) => {
  const waits: Promise<unknown>[] = [];
  return {
    event: {
      data: { json: () => payload, text: () => String(payload) },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    },
    waits,
  };
};

const clickEvent = (data: Record<string, unknown>, action = '') => {
  const waits: Promise<unknown>[] = [];
  return {
    event: {
      action,
      notification: { close: jest.fn(), data },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    },
    waits,
  };
};

const CARE = { eventId: 'ev 1', careType: 'routine', sourceId: 'r1', occurrenceAt: '2026-10-04T06:00:00.000Z', animalId: 'a1' };

describe('sw.js', () => {
  it('push : affiche la notification avec titre, corps, icône et tag de l’événement', async () => {
    const sw = loadServiceWorker();
    const { event, waits } = pushEvent({
      title: 'Nourrir Rex',
      body: 'Rex',
      data: { eventId: 'ev1', locale: 'fr' },
    });

    sw.listeners.push(event);
    await Promise.all(waits);

    expect(sw.showNotification).toHaveBeenCalledWith(
      'Nourrir Rex',
      expect.objectContaining({
        body: 'Rex',
        icon: '/icons/icon-192.png',
        tag: 'ev1',
        data: { eventId: 'ev1', locale: 'fr' },
      }),
    );
  });

  it('push : charge vide ou illisible, un texte s’affiche quand même', async () => {
    const sw = loadServiceWorker();
    const { event, waits } = pushEvent({});
    sw.listeners.push(event);
    sw.listeners.push({
      data: { json: () => { throw new Error('bad json'); }, text: () => 'Vous avez un rappel Captivia.' },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    });
    await Promise.all(waits);
    expect(sw.showNotification).toHaveBeenCalledWith('Captivia', expect.objectContaining({ body: 'Notification', actions: [] }));
    expect(sw.showNotification).toHaveBeenCalledWith('Captivia', expect.objectContaining({ body: 'Vous avez un rappel Captivia.' }));
  });

  it('push : « Fait » et « Plus tard » dans la langue du compte, pour un soin seulement', async () => {
    const sw = loadServiceWorker();
    const actions = (data: object) => {
      sw.listeners.push(pushEvent({ data }).event);
      return sw.showNotification.mock.lastCall[1].actions;
    };
    expect(actions({ ...CARE, locale: 'de' })).toEqual([
      { action: 'done', title: 'Erledigt' },
      { action: 'snooze', title: 'Später' },
    ]);
    expect(actions({ ...CARE, locale: 'xx' }).map((a: { title: string }) => a.title)).toEqual(['Fait', 'Plus tard']);
    expect(actions({ ...CARE, careType: 'reminder', locale: 'fr' })).toHaveLength(2);
    // Essai, envoi groupé ; rendez-vous et vaccin, annoncés des jours à l'avance : rien à cocher.
    expect(actions({ eventId: 'ev1', locale: 'fr' })).toEqual([]);
    expect(actions({ ...CARE, careType: 'vet_appointment', locale: 'fr' })).toEqual([]);
    expect(actions({ ...CARE, careType: 'vaccination', locale: 'fr' })).toEqual([]);
  });

  const open = async (data: Record<string, unknown>, action?: string) => {
    const sw = loadServiceWorker();
    const { event, waits } = clickEvent(data, action);
    sw.listeners.notificationclick(event);
    await Promise.all(waits);
    expect(event.notification.close).toHaveBeenCalled();
    return sw.openWindow.mock.lastCall[0] as string;
  };

  it('toucher : ouvre le soin dans l’agenda, à la même adresse que l’app', async () => {
    expect(await open({ ...CARE, locale: 'pt' })).toBe(`/pt${careLink(CARE)}`);
    expect(await open({ ...CARE, locale: '../evil' })).toBe(careLink(CARE));
    expect(await open({ locale: 'fr' })).toBe('/fr/agenda');
    expect(await open({})).toBe('/agenda');
  });

  it('toucher un bouton : l’action part dans l’adresse ; une action inconnue est ignorée', async () => {
    expect(await open(CARE, 'done')).toBe(`${careLink(CARE)}&action=done`);
    expect(await open(CARE, 'snooze')).toBe(`${careLink(CARE)}&action=snooze`);
    expect(await open(CARE, 'delete')).toBe(careLink(CARE));
  });

  it('toucher : ouvre la publication d’une réponse de la communauté', async () => {
    expect(await open({ communityPostId: 'p 1', locale: 'de' })).toBe('/de/communaute/publication/p%201');
  });

  it('toucher : ouvre la conversation d’un message privé', async () => {
    expect(await open({ communityMessageFrom: 'gecko.lea', locale: 'it' })).toBe('/it/communaute/messages/gecko.lea');
  });

  it('toucher : un mot laissé par la personne qui garde ouvre la page des gardes', async () => {
    expect(await open({ careShareId: 's1', locale: 'de' })).toBe('/de/mes-animaux/garde');
  });

  it('click : réutilise un onglet ouvert (focus + navigate) au lieu d’en ouvrir un nouveau', async () => {
    const sw = loadServiceWorker();
    const client = {
      focus: jest.fn().mockResolvedValue(undefined),
      navigate: jest.fn().mockResolvedValue(undefined),
    };
    sw.matchAll.mockResolvedValue([client]);
    const { event, waits } = clickEvent({ locale: 'en' });

    sw.listeners.notificationclick(event);
    await Promise.all(waits);

    expect(client.focus).toHaveBeenCalled();
    expect(client.navigate).toHaveBeenCalledWith('/en/agenda');
    expect(sw.openWindow).not.toHaveBeenCalled();
  });
});
