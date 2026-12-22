/** Deux avertissements discrets : rien n'est joignable, et l'appareil n'est pas à l'heure du compte. */
import { fireEvent, screen, waitFor } from '@testing-library/react';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => jest.requireActual('@/test-support/care').navigationMock());
let mockSession: { user: object | null; token: string | null } = { user: { id: 'u1' }, token: 'jwt' };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockSession }));
const mockNative = jest.fn(() => false);
jest.mock('@/lib/platform', () => ({ ...jest.requireActual('@/lib/platform'), isNative: () => mockNative() }));
const mockResolve = jest.fn();
const mockSubscribe = jest.fn();
jest.mock('@/lib/web-push', () => ({
  isWebPushSupported: () => true,
  resolvePushStatus: (...args: unknown[]) => mockResolve(...args),
  subscribeToPush: (...args: unknown[]) => mockSubscribe(...args),
}));
const mockPermission = jest.fn(async () => 'granted');
jest.mock('@/lib/local-reminders', () => ({ areLocalRemindersEnabled: async () => true, getReminderPermission: () => mockPermission() }));
const mockDevice = jest.fn((): string | null => 'America/New_York');
jest.mock('@/lib/zoned-time', () => ({ ...jest.requireActual('@/lib/zoned-time'), deviceTimeZone: () => mockDevice() }));

import { TIME_ZONE_CHANGED_EVENT } from '@/lib/care-events';
import { resetReminderSettingsCache, type NotificationCapabilities } from '@/lib/reminder-settings';
import { fakeApi, jsonResponse, renderFrench, settle } from '@/test-support/care';
import { ReachabilityNotice } from '../ReachabilityNotice';
import { TimeZonePrompt } from '../TimeZonePrompt';
import { reachFix } from '../useReachability';

const caps = (reachability = {}, over = {}) =>
  ({
    push: true, nativePush: false, email: true, publicKey: 'key',
    reachability: { reachable: false, channel: 'push', effectiveChannel: 'push', browsers: 0, phones: 0, email: 'verified', emailFallback: false, ...reachability },
    ...over,
  }) as NotificationCapabilities;

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  resetReminderSettingsCache();
  mockSession = { user: { id: 'u1' }, token: 'jwt' };
  mockNative.mockReturnValue(false);
  mockPermission.mockResolvedValue('granted');
  mockDevice.mockReturnValue('America/New_York');
  mockResolve.mockResolvedValue('unsubscribed');
  mockSubscribe.mockResolvedValue({ status: 'subscribed' });
});

describe('le geste qui convient à l’appareil', () => {
  const web = { native: false, homeScreen: false };
  it.each([
    ['app sans permission', caps(), 'unsupported', { native: true, homeScreen: false }, 'phone'],
    ['navigateur prêt', caps(), 'unsubscribed', web, 'browser'],
    ['iPhone hors écran d’accueil', caps(), 'unsupported', { native: false, homeScreen: true }, 'homeScreen'],
    ['notifications refusées', caps(), 'denied', web, 'blocked'],
    ['refusées, mais une adresse à confirmer suffit', caps({ email: 'unverified' }), 'denied', web, 'email'],
    ['essai sans compte', caps({ email: 'none' }), 'unsupported', web, 'account'],
    ['envoi suspendu', caps({}, { push: false }), 'unavailable', web, 'settings'],
  ] as const)('%s', (_name, capabilities, push, device, fix) => {
    expect(reachFix(capabilities, push, device)).toBe(fix);
  });
});

describe('ReachabilityNotice', () => {
  const start = (capabilities: unknown = caps()) => {
    const api = fakeApi({ 'GET /users/me/notification-capabilities': capabilities, 'POST /auth/resend-verification': {} });
    return { api, ...renderFrench(<ReachabilityNotice token="jwt" />) };
  };
  const title = 'Vos rappels ne vous parviennent pas encore';

  it('active les notifications d’un clic, puis disparaît', async () => {
    const { api } = start();
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(mockSubscribe).not.toHaveBeenCalled();
    api.routes['GET /users/me/notification-capabilities'] = caps({ reachable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Activer les notifications' }));
    await waitFor(() => expect(screen.queryByText(title)).not.toBeInTheDocument());
    expect(mockSubscribe).toHaveBeenCalledWith('jwt', 'key');
  });

  it('ne propose l’e-mail que s’il peut servir', async () => {
    const { unmount } = start();
    expect(await screen.findByText(/choisissez l’e-mail/)).toBeInTheDocument();
    unmount();
    resetReminderSettingsCache();
    start(caps({ email: 'none' }));
    expect(await screen.findByText(/vos rappels y arriveront/)).toBeInTheDocument();
    expect(screen.queryByText(/choisissez l’e-mail/)).not.toBeInTheDocument();
  });

  it('un refus du navigateur explique où l’autoriser', async () => {
    mockSubscribe.mockResolvedValue({ status: 'denied' });
    start();
    fireEvent.click(await screen.findByRole('button', { name: 'Activer les notifications' }));
    expect(await screen.findByText(/Les notifications sont refusées dans ce navigateur/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Régler mes rappels' })).toHaveAttribute('href', '/parametres/notifications');
  });

  it('ne dit rien quand un canal marche, quand le téléphone sonne, ni quand l’API ne répond pas', async () => {
    const reachable = start(caps({ reachable: true }));
    await settle();
    expect(reachable.container).toBeEmptyDOMElement();
    reachable.unmount();
    resetReminderSettingsCache();

    mockNative.mockReturnValue(true);
    const phone = start();
    await settle();
    expect(phone.container).toBeEmptyDOMElement();
    phone.unmount();
    resetReminderSettingsCache();

    const failing = start(jsonResponse({}, 500));
    await settle();
    expect(failing.container).toBeEmptyDOMElement();
  });

  it('dans l’app sans permission : renvoie vers les réglages', async () => {
    mockNative.mockReturnValue(true);
    mockPermission.mockResolvedValue('denied');
    start();
    expect(await screen.findByText(/Autorisez les notifications sur ce téléphone/)).toBeInTheDocument();
  });

  it('« Masquer » vaut un mois, sur toutes les pages', async () => {
    const { unmount } = start();
    fireEvent.click(await screen.findByRole('button', { name: 'Masquer' }));
    expect(screen.queryByText(title)).not.toBeInTheDocument();
    unmount();
    start();
    await settle();
    expect(screen.queryByText(title)).not.toBeInTheDocument();
    localStorage.setItem('captivia:reach-notice-hidden', String(Date.now() - 31 * 86_400_000));
    start();
    expect(await screen.findByText(title)).toBeInTheDocument();
  });
});

describe('TimeZonePrompt', () => {
  const start = (timeZone = 'Europe/Paris') => {
    const api = fakeApi({
      'GET /users/me/notification-preferences': { timeZone },
      'PATCH /users/me/notification-preferences': ({ body }: { body: unknown }) => body,
    });
    return { api, ...renderFrench(<TimeZonePrompt />) };
  };

  it('propose, sans rien changer d’office ; accepter fait suivre l’agenda', async () => {
    const changed = jest.fn();
    window.addEventListener(TIME_ZONE_CHANGED_EVENT, changed);
    const { api } = start();
    const follow = await screen.findByRole('button', { name: 'Suivre cet appareil' });
    expect(api.writes()).toEqual([]);
    fireEvent.click(follow);
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    expect(api.writes()).toEqual([{ method: 'PATCH', path: '/users/me/notification-preferences', body: { timeZone: 'America/New_York' } }]);
    expect(changed).toHaveBeenCalledTimes(1);
    window.removeEventListener(TIME_ZONE_CHANGED_EVENT, changed);
  });

  it('« Garder » vaut pour ce voyage ; un autre fuseau repose la question', async () => {
    const { unmount } = start();
    fireEvent.click(await screen.findByRole('button', { name: 'Garder l’heure actuelle' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    unmount();
    const again = start();
    await settle();
    expect(again.container).toBeEmptyDOMElement();
    again.unmount();
    mockDevice.mockReturnValue('Asia/Tokyo');
    start();
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });

  it('même heure sous un autre nom, ou personne de connecté : rien', async () => {
    mockDevice.mockReturnValue('Europe/Brussels');
    const same = start();
    await settle();
    expect(same.container).toBeEmptyDOMElement();
    same.unmount();
    mockDevice.mockReturnValue('Asia/Tokyo');
    mockSession = { user: null, token: null };
    const { api, container } = start();
    await settle();
    expect(container).toBeEmptyDOMElement();
    expect(api.calls).toEqual([]);
  });
});
