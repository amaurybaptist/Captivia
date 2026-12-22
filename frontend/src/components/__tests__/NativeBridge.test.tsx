import { act, fireEvent, render, screen } from '@testing-library/react';
import { CARE_CHANGED_EVENT, CARE_SCHEDULED_EVENT } from '@/lib/care-events';

// --- Plugins et dépendances mockés ------------------------------------------
type Listener = (payload: never) => void;
const listeners = new Map<string, Listener>();
const removed: string[] = [];
const addListener = (name: string, fn: Listener) => {
  listeners.set(name, fn);
  return Promise.resolve({ remove: async () => void removed.push(name) });
};
const mockApp = {
  addListener: jest.fn(addListener),
  minimizeApp: jest.fn(async () => undefined),
  getLaunchUrl: jest.fn(async () => ({ url: 'https://captivia-app.netlify.app/en/animal-public/kaa-1' })),
};
jest.mock('@capacitor/app', () => ({ App: mockApp }));
jest.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: { addListener: (name: string, fn: Listener) => addListener(name, fn) },
}));
jest.mock('@capacitor/push-notifications', () => ({
  PushNotifications: { addListener: (name: string, fn: Listener) => addListener(name, fn) },
}));

jest.mock('@/lib/native-appearance', () => ({ followAppearance: () => () => undefined }));

const mockIsNative = jest.fn(() => true);
jest.mock('@/lib/platform', () => ({
  IS_MOBILE_BUILD: false,
  isNative: () => mockIsNative(),
  tokenStorage: { settled: async () => undefined },
  animalDetailPath: (id: string) => `/mes-animaux/detail?id=${encodeURIComponent(id)}`,
}));

jest.mock('../../../i18n/routing', () => ({
  routing: { locales: ['fr', 'en', 'es', 'de', 'it', 'pt'], defaultLocale: 'fr' },
}));

type SyncResultLike = { outcome: string; count: number; source: string | null; planned?: number; coveredUntil?: Date };
const mockSync = jest.fn<Promise<SyncResultLike>, unknown[]>(async () => ({ outcome: 'scheduled', count: 0, source: 'network' }));
const mockClear = jest.fn(async () => undefined);
const mockPermission = jest.fn(async () => 'granted');
const mockAsked = jest.fn(async () => false);
const mockRequest = jest.fn(async () => 'granted');
const mockMarkAsked = jest.fn(async () => undefined);
jest.mock('@/lib/local-reminders', () => ({
  ...jest.requireActual('@/lib/local-reminders'),
  syncLocalReminders: (...args: unknown[]) => mockSync(...args),
  clearLocalReminders: () => mockClear(),
  getReminderPermission: () => mockPermission(),
  wasReminderPermissionAsked: () => mockAsked(),
  areLocalRemindersEnabled: async () => true,
  requestReminderPermission: () => mockRequest(),
  markReminderPermissionAsked: () => mockMarkAsked(),
}));

const mockSyncPush = jest.fn(async () => undefined);
const mockForgetPush = jest.fn();
jest.mock('@/lib/native-push', () => ({
  ...jest.requireActual('@/lib/native-push'),
  syncNativePush: (...args: unknown[]) => mockSyncPush(...(args as [])),
  forgetNativePushSession: () => mockForgetPush(),
}));

const mockSyncPurchases = jest.fn(async () => true);
jest.mock('@/lib/purchases', () => ({
  syncPurchasesUser: (...args: unknown[]) => mockSyncPurchases(...(args as [])),
}));

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));

type AuthState = { user: { id: string; isGuest?: boolean } | null; token: string | null; isLoading: boolean };
let mockAuth: AuthState = { user: null, token: null, isLoading: true };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockAuth }));

import { NativeMount } from '../native/NativeMount';
import { NativeBridgeEffects, handleBackButton } from '../native/NativeBridge';
import { REMINDER_KIND } from '@/lib/local-reminders';

const flush = () => act(async () => {
  await new Promise((r) => setTimeout(r, 0));
});

const fire = (name: string, payload: unknown) => act(() => (listeners.get(name) as (p: unknown) => void)(payload));

beforeEach(() => {
  listeners.clear();
  removed.length = 0;
  jest.clearAllMocks();
  mockIsNative.mockReturnValue(true);
  mockAuth = { user: null, token: null, isLoading: true };
  mockSync.mockResolvedValue({ outcome: 'scheduled', count: 0, source: 'network' });
  mockPermission.mockResolvedValue('granted');
  mockAsked.mockResolvedValue(false);
  mockRequest.mockResolvedValue('granted');
});

describe('handleBackButton', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('ferme d’abord une fenêtre modale ouverte (Échap)', () => {
    document.body.innerHTML = '<div role="dialog"><button>ok</button></div>';
    const onKey = jest.fn();
    document.addEventListener('keydown', onKey);
    const back = jest.fn();
    const leaveApp = jest.fn();
    expect(handleBackButton(true, { leaveApp, history: { back } as unknown as History })).toBe('dismiss');
    expect(onKey).toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
    expect(back).not.toHaveBeenCalled();
    expect(leaveApp).not.toHaveBeenCalled();
    document.removeEventListener('keydown', onKey);
  });

  it("revient dans l'historique quand c'est possible", () => {
    const back = jest.fn();
    const leaveApp = jest.fn();
    expect(handleBackButton(true, { leaveApp, history: { back } as unknown as History })).toBe('back');
    expect(back).toHaveBeenCalled();
    expect(leaveApp).not.toHaveBeenCalled();
  });

  it("sinon quitte l'app", () => {
    const back = jest.fn();
    const leaveApp = jest.fn();
    expect(handleBackButton(false, { leaveApp, history: { back } as unknown as History })).toBe('leave');
    expect(leaveApp).toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
  });
});

describe('NativeBridge', () => {
  it('ne fait rien sur le web (hors export mobile)', async () => {
    const { container } = render(<NativeMount />);
    await flush();
    expect(container.innerHTML).toBe('');
    expect(mockApp.addListener).not.toHaveBeenCalled();
  });

  it("n'enregistre aucun écouteur hors de l'app native", async () => {
    mockIsNative.mockReturnValue(false);
    mockAuth = { user: { id: 'u1' }, token: 'jwt', isLoading: false };
    render(<NativeBridgeEffects />);
    await flush();
    expect(mockApp.addListener).not.toHaveBeenCalled();
    expect(mockSync).not.toHaveBeenCalled();
    expect(mockSyncPurchases).not.toHaveBeenCalled();
  });

  // Doit rester le premier montage natif du fichier : l'URL de lancement est consommée une fois par exécution.
  it("ouvre l'URL de lancement (lien universel à froid) une seule fois", async () => {
    const first = render(<NativeBridgeEffects />);
    await flush();
    expect(mockApp.getLaunchUrl).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/en/animal-public/?slug=kaa-1');
    first.unmount();
    render(<NativeBridgeEffects />);
    await flush();
    expect(mockApp.getLaunchUrl).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('écoute les liens, le premier plan, le bouton retour et les rappels touchés ; les retire au démontage', async () => {
    const { unmount } = render(<NativeBridgeEffects />);
    await flush();
    expect([...listeners.keys()].sort()).toEqual(
      [
        'appRestoredResult',
        'appStateChange',
        'appUrlOpen',
        'backButton',
        'localNotificationActionPerformed',
        'pushNotificationActionPerformed',
      ].sort(),
    );
    unmount();
    expect(removed.sort()).toEqual([...listeners.keys()].sort());
  });

  it('ouvre la route de l’app pour un lien universel, ignore un domaine étranger', async () => {
    render(<NativeBridgeEffects />);
    await flush();
    mockPush.mockClear();
    fire('appUrlOpen', { url: 'https://captivia-app.netlify.app/mes-animaux/abc' });
    expect(mockPush).toHaveBeenLastCalledWith('/fr/mes-animaux/detail/?id=abc');
    fire('appUrlOpen', { url: 'https://captivia-app.netlify.app/en/reset-password?token=t0k' });
    expect(mockPush).toHaveBeenLastCalledWith('/en/reset-password/?token=t0k');
    mockPush.mockClear();
    fire('appUrlOpen', { url: 'https://evil.example/mes-animaux/abc' });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it.each([
    ['locale', 'localNotificationActionPerformed', (data: object) => ({ id: 1, extra: { kind: REMINDER_KIND, ...data } })],
    ['distante (W6-07)', 'pushNotificationActionPerformed', (data: object) => ({ id: 'm1', data: { kind: 'captivia-push', ...data } })],
  ])('une notification %s touchée ouvre le soin dans l’agenda', async (_name, event, notification) => {
    render(<NativeBridgeEffects />);
    await flush();
    mockPush.mockClear();
    const occurrenceAt = '2026-10-04T06:00:00.000Z';
    fire(event, { actionId: 'tap', notification: notification({ careType: 'routine', sourceId: 'r1', occurrenceAt, animalId: 'a1' }) });
    const route = mockPush.mock.lastCall[0] as string;
    expect(route.startsWith('/fr/agenda/?')).toBe(true);
    expect(Object.fromEntries(new URL(route, 'https://x').searchParams)).toEqual({ soinType: 'routine', source: 'r1', heure: occurrenceAt });

    fire(event, { actionId: 'tap', notification: notification({}) });
    expect(mockPush).toHaveBeenLastCalledWith('/fr/agenda/');
    mockPush.mockClear();
    fire(event, { actionId: 'tap', notification: notification({ kind: 'autre', sourceId: 'x' }) });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('bouton retour Android : historique, sinon sortie', async () => {
    const back = jest.spyOn(window.history, 'back').mockImplementation(() => undefined);
    render(<NativeBridgeEffects />);
    await flush();
    fire('backButton', { canGoBack: true });
    expect(back).toHaveBeenCalled();
    fire('backButton', { canGoBack: false });
    expect(mockApp.minimizeApp).toHaveBeenCalled();
    back.mockRestore();
  });

  describe('rappels locaux', () => {
    it('lancement à froid avec session : synchronise sans demander la permission', async () => {
      const view = render(<NativeBridgeEffects />);
      mockAuth = { user: { id: 'u1' }, token: 'jwt', isLoading: false };
      view.rerender(<NativeBridgeEffects />);
      await flush();
      expect(mockSync).toHaveBeenCalledTimes(1);
      expect(mockSync).toHaveBeenCalledWith(expect.objectContaining({ token: 'jwt', userId: 'u1', prompt: false }));
    });

    it('retour au premier plan : resynchronise', async () => {
      mockAuth = { user: { id: 'u1' }, token: 'jwt', isLoading: false };
      render(<NativeBridgeEffects />);
      await flush();
      mockSync.mockClear();
      fire('appStateChange', { isActive: true });
      expect(mockSync).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', prompt: false }));
      mockSync.mockClear();
      fire('appStateChange', { isActive: false });
      expect(mockSync).not.toHaveBeenCalled();
    });

    it('connexion (ou essai invité) pendant la session : explication proposée, jamais la boîte système directement', async () => {
      mockPermission.mockResolvedValue('prompt');
      mockSync.mockResolvedValue({ outcome: 'no-permission', count: 0, source: 'network', planned: 2 });
      const view = render(<NativeBridgeEffects />);
      mockAuth = { user: null, token: null, isLoading: false };
      view.rerender(<NativeBridgeEffects />);
      await flush();
      expect(mockSync).not.toHaveBeenCalled();
      mockAuth = { user: { id: 'guest-1' }, token: 'jwt-guest', isLoading: false };
      view.rerender(<NativeBridgeEffects />);
      await flush();
      expect(mockSync).toHaveBeenCalledWith(expect.objectContaining({ userId: 'guest-1', prompt: false }));
      expect(mockRequest).not.toHaveBeenCalled();
      expect(screen.getByRole('dialog')).toHaveTextContent('primerTitle');

      // « Activer » : boîte système, puis rappels et push synchronisés.
      mockSync.mockResolvedValue({ outcome: 'scheduled', count: 2, source: 'network', coveredUntil: new Date(2030, 0, 1) });
      mockSyncPush.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'primerAccept' }));
      await flush();
      expect(mockRequest).toHaveBeenCalledTimes(1);
      expect(mockSyncPush).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'scheduled' }),
        { authToken: 'jwt-guest', locale: 'fr' },
      );
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('rien à rappeler, permission déjà proposée ou refusée : aucune explication', async () => {
      mockPermission.mockResolvedValue('prompt');
      mockSync.mockResolvedValue({ outcome: 'no-permission', count: 0, source: 'network', planned: 0 });
      const view = render(<NativeBridgeEffects />);
      mockAuth = { user: null, token: null, isLoading: false };
      view.rerender(<NativeBridgeEffects />);
      await flush();
      mockAuth = { user: { id: 'u1' }, token: 'jwt', isLoading: false };
      view.rerender(<NativeBridgeEffects />);
      await flush();
      expect(screen.queryByRole('dialog')).toBeNull();

      mockSync.mockResolvedValue({ outcome: 'no-permission', count: 0, source: 'network', planned: 3 });
      mockAsked.mockResolvedValue(true);
      act(() => window.dispatchEvent(new Event(CARE_SCHEDULED_EVENT)));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 450));
      });
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('premier soin créé : explication proposée ; « Plus tard » ne demande rien', async () => {
      mockPermission.mockResolvedValue('prompt');
      mockAuth = { user: { id: 'u1' }, token: 'jwt', isLoading: false };
      render(<NativeBridgeEffects />);
      await flush();
      // Lancement à froid : jamais d'explication.
      expect(screen.queryByRole('dialog')).toBeNull();

      act(() => {
        window.dispatchEvent(new Event(CARE_SCHEDULED_EVENT));
        window.dispatchEvent(new Event(CARE_SCHEDULED_EVENT));
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 450));
      });
      expect(screen.getByRole('dialog')).toHaveTextContent('primerBody');
      fireEvent.click(screen.getByRole('button', { name: 'primerLater' }));
      await flush();
      expect(mockMarkAsked).toHaveBeenCalledTimes(1);
      expect(mockRequest).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('soin créé, permission accordée : rappels et push resynchronisés (regroupés)', async () => {
      mockAuth = { user: { id: 'u1' }, token: 'jwt', isLoading: false };
      render(<NativeBridgeEffects />);
      await flush();
      mockSync.mockClear();
      act(() => {
        for (let i = 0; i < 3; i++) window.dispatchEvent(new Event(CARE_SCHEDULED_EVENT));
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 450));
      });
      expect(mockSync).toHaveBeenCalledTimes(1);
      expect(mockSyncPush).toHaveBeenLastCalledWith(expect.objectContaining({ outcome: 'scheduled' }), {
        authToken: 'jwt',
        locale: 'fr',
      });
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('soin coché, reporté ou supprimé : rappels du téléphone mis à jour, sans proposer la permission', async () => {
      mockAuth = { user: { id: 'u1' }, token: 'jwt', isLoading: false };
      render(<NativeBridgeEffects />);
      await flush();
      mockSync.mockClear();
      const change = async () => {
        act(() => window.dispatchEvent(new Event(CARE_CHANGED_EVENT)));
        await act(async () => {
          await new Promise((r) => setTimeout(r, 450));
        });
      };
      await change();
      expect(mockSync).toHaveBeenCalledTimes(1);

      mockPermission.mockResolvedValue('prompt');
      await change();
      expect(mockSync).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('déconnexion : annule les rappels', async () => {
      mockAuth = { user: { id: 'u1' }, token: 'jwt', isLoading: false };
      const view = render(<NativeBridgeEffects />);
      await flush();
      mockAuth = { user: null, token: null, isLoading: false };
      view.rerender(<NativeBridgeEffects />);
      await flush();
      expect(mockClear).toHaveBeenCalledTimes(1);
      // Plus de renvoi spontané du jeton push pour ce compte.
      expect(mockForgetPush).toHaveBeenCalled();
    });

    it('ne resynchronise pas quand seul le jeton change (rotation)', async () => {
      mockAuth = { user: { id: 'u1' }, token: 'jwt', isLoading: false };
      const view = render(<NativeBridgeEffects />);
      await flush();
      mockAuth = { user: { id: 'u1' }, token: 'jwt-2', isLoading: false };
      view.rerender(<NativeBridgeEffects />);
      await flush();
      expect(mockSync).toHaveBeenCalledTimes(1);
      // … mais le prochain retour au premier plan utilise le nouveau jeton.
      fire('appStateChange', { isActive: true });
      expect(mockSync).toHaveBeenLastCalledWith(expect.objectContaining({ token: 'jwt-2' }));
    });
  });

  describe('achats intégrés (RevenueCat)', () => {
    it('attend la fin du chargement de la session', async () => {
      render(<NativeBridgeEffects />);
      await flush();
      expect(mockSyncPurchases).not.toHaveBeenCalled();
    });

    it('compte connecté : identifie le compte ; déconnexion : logOut', async () => {
      mockAuth = { user: { id: 'u1' }, token: 'jwt', isLoading: false };
      const view = render(<NativeBridgeEffects />);
      await flush();
      expect(mockSyncPurchases).toHaveBeenLastCalledWith({ id: 'u1', isGuest: false });
      mockAuth = { user: null, token: null, isLoading: false };
      view.rerender(<NativeBridgeEffects />);
      await flush();
      expect(mockSyncPurchases).toHaveBeenLastCalledWith(null);
    });

    it('invité puis création de compte (même id) : identifié seulement une fois devenu compte', async () => {
      mockAuth = { user: { id: 'g1', isGuest: true }, token: 'jwt', isLoading: false };
      const view = render(<NativeBridgeEffects />);
      await flush();
      expect(mockSyncPurchases).toHaveBeenLastCalledWith({ id: 'g1', isGuest: true });
      mockAuth = { user: { id: 'g1', isGuest: false }, token: 'jwt-2', isLoading: false };
      view.rerender(<NativeBridgeEffects />);
      await flush();
      expect(mockSyncPurchases).toHaveBeenLastCalledWith({ id: 'g1', isGuest: false });
      expect(mockSyncPurchases).toHaveBeenCalledTimes(2);
    });
  });
});

it('écoute la photo rendue par Android après l’URL de lancement, que le système rejoue', async () => {
  mockApp.addListener.mockClear();
  render(<NativeBridgeEffects />);
  await flush();
  const names = mockApp.addListener.mock.calls.map(([name]) => name);
  expect(names.at(-1)).toBe('appRestoredResult');
});

describe('lien de lancement', () => {
  const url = 'https://captivia.net/de/jeu';
  beforeEach(() => {
    sessionStorage.clear();
    mockApp.getLaunchUrl.mockResolvedValue({ url });
  });

  it('n’est pas rejoué après un rechargement de la page', async () => {
    const first = render(<NativeBridgeEffects />);
    await flush();
    expect(mockPush).toHaveBeenCalledTimes(1);
    first.unmount();
    render(<NativeBridgeEffects />);
    await flush();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('déjà apporté par appUrlOpen : ouvert une seule fois', async () => {
    mockApp.addListener.mockImplementation((name: string, fn: Listener) => {
      if (name === 'appUrlOpen') (fn as (p: unknown) => void)({ url });
      return addListener(name, fn);
    });
    render(<NativeBridgeEffects />);
    await flush();
    expect(mockPush).toHaveBeenCalledTimes(1);
    mockApp.addListener.mockImplementation(addListener);
  });
});
