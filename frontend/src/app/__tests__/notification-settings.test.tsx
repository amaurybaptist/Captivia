/** La seule page des rappels : où ils arrivent, l'essai, et des réglages enregistrés un à un. */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => jest.requireActual('@/test-support/care').navigationMock());
const mockSession = { user: { id: 'u1', email: 'moi@example.com', isGuest: false }, token: 'jwt', isLoading: false };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockSession }));
const mockResolve = jest.fn();
const mockSubscribe = jest.fn();
const mockUnsubscribe = jest.fn();
jest.mock('@/lib/web-push', () => ({
  isWebPushSupported: () => true,
  resolvePushStatus: (...args: unknown[]) => mockResolve(...args),
  subscribeToPush: (...args: unknown[]) => mockSubscribe(...args),
  unsubscribeFromPush: (...args: unknown[]) => mockUnsubscribe(...args),
}));
const mockHomeScreen = jest.fn(() => false);
jest.mock('@/lib/web-app', () => ({ needsHomeScreen: () => mockHomeScreen() }));

import { resetReminderSettingsCache } from '@/lib/reminder-settings';
import { deferred, fakeApi, jsonResponse, renderFrench, settle } from '@/test-support/care';
import NotificationsPage from '../[locale]/(app)/parametres/notifications/page';

let stored: Record<string, unknown>;
const capabilities = (reachability = {}, over = {}) => ({
  push: true, nativePush: false, email: true, publicKey: 'key',
  reachability: { reachable: true, channel: 'push', effectiveChannel: 'push', browsers: 0, phones: 0, email: 'verified', emailFallback: true, ...reachability },
  ...over,
});
let api: ReturnType<typeof fakeApi>;
const start = (caps: unknown = capabilities()) => {
  api = fakeApi({
    'GET /users/me/notification-preferences': () => stored,
    'PATCH /users/me/notification-preferences': ({ body }: { body: unknown }) => (stored = { ...stored, ...(body as object) }),
    'GET /users/me/notification-capabilities': caps,
    'POST /users/me/test-notification': { sent: true, push: true, email: false },
  });
  return renderFrench(<NotificationsPage />);
};
const delivery = () => screen.findByRole('region', { name: 'Où arrivent vos rappels' });
const patches = () => api.writes().filter(({ method }) => method === 'PATCH').map(({ body }) => body);

beforeEach(() => {
  jest.clearAllMocks();
  resetReminderSettingsCache();
  stored = { deliveryChannel: 'push', emailFallback: true, quietHours: null, medicationsAnytime: true, snooze: 10, timeZone: 'Europe/Brussels', types: { Mue: true }, typeSchedules: {} };
  mockResolve.mockResolvedValue('unsubscribed');
  mockSubscribe.mockResolvedValue({ status: 'subscribed' });
  mockUnsubscribe.mockResolvedValue(true);
  mockHomeScreen.mockReturnValue(false);
});

describe('où arrivent les rappels', () => {
  it('ne se dit activé qu’avec un abonnement, et n’active qu’après un clic', async () => {
    start();
    const card = await delivery();
    expect(await within(card).findByText('Notifications désactivées.')).toBeInTheDocument();
    expect(mockSubscribe).not.toHaveBeenCalled();
    mockResolve.mockResolvedValue('subscribed');
    fireEvent.click(within(card).getByRole('button', { name: 'Activer' }));
    expect(await within(card).findByText(/Notifications activées/)).toBeInTheDocument();
    expect(mockSubscribe).toHaveBeenCalledWith('jwt', 'key');
  });

  it('nomme les autres appareils et l’adresse de secours', async () => {
    mockResolve.mockResolvedValue('subscribed');
    start(capabilities({ browsers: 2, phones: 1 }));
    const card = await delivery();
    expect(await within(card).findByText('1 navigateur et 1 téléphone avec l’app')).toBeInTheDocument();
    expect(within(card).getByText('moi@example.com, seulement si aucun appareil ne vous prévient.')).toBeInTheDocument();
  });

  it('un abonnement se retire même quand l’envoi est suspendu côté serveur', async () => {
    mockResolve.mockResolvedValue('paused');
    start(capabilities({ browsers: 1 }, { push: false, publicKey: null }));
    const card = await delivery();
    expect(await within(card).findByText(/indisponibles pour le moment/)).toBeInTheDocument();
    mockResolve.mockResolvedValue('unavailable');
    fireEvent.click(within(card).getByRole('button', { name: 'Désactiver' }));
    await waitFor(() => expect(within(card).queryByRole('button', { name: 'Désactiver' })).not.toBeInTheDocument());
    expect(mockUnsubscribe).toHaveBeenCalledWith('jwt');
    expect(within(card).queryByRole('button', { name: 'Activer' })).not.toBeInTheDocument();
  });

  it('prévient quand rien n’est joignable ; sur iPhone, explique l’écran d’accueil', async () => {
    mockHomeScreen.mockReturnValue(true);
    mockResolve.mockResolvedValue('unsupported');
    start(capabilities({ reachable: false, email: 'none' }));
    const card = await delivery();
    expect(await within(card).findByText('Vos rappels ne vous parviennent pas encore')).toBeInTheDocument();
    expect(within(card).getAllByText(/écran d’accueil/).length).toBeGreaterThan(0);
  });

  it('l’essai dit ce qui est vraiment parti', async () => {
    start();
    const card = await delivery();
    const send = async () => fireEvent.click(await within(card).findByRole('button', { name: 'Envoyer un essai' }));
    await send();
    expect(await within(card).findByText('Essai envoyé à vos appareils.')).toBeInTheDocument();
    api.routes['POST /users/me/test-notification'] = { sent: false, push: false, email: false };
    await send();
    expect(await within(card).findByText(/Rien n’est parti/)).toBeInTheDocument();
    api.routes['POST /users/me/test-notification'] = jsonResponse({}, 429);
    await send();
    expect(await within(card).findByText(/Attendez une minute/)).toBeInTheDocument();
  });
});

describe('les réglages', () => {
  it('l’e-mail non configuré ne se choisit pas, et la page dit pourquoi', async () => {
    start(capabilities({}, { email: false }));
    const channel = await screen.findByRole('region', { name: 'Comment vous prévenir' });
    await waitFor(() => expect(within(channel).getByRole('radio', { name: 'Par e-mail' })).toBeDisabled());
    expect(within(channel).getByRole('radio', { name: 'Par notification et par e-mail' })).toBeDisabled();
    expect(within(channel).getByText(/Les rappels par e-mail sont indisponibles/)).toBeInTheDocument();
  });

  it('deux changements coup sur coup sont gardés tous les deux', async () => {
    start();
    const first = deferred<void>();
    const channel = await screen.findByRole('region', { name: 'Comment vous prévenir' });
    api.routes['PATCH /users/me/notification-preferences'] = async ({ body }: { body: unknown }) => {
      if (patches().length === 1) await first.promise;
      return (stored = { ...stored, ...(body as object) });
    };
    fireEvent.click(within(channel).getByRole('radio', { name: 'Par e-mail' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Mue/ }));
    first.resolve();
    await waitFor(() => expect(patches()).toHaveLength(2));
    await settle();
    // Chaque envoi ne porte que ce qui change : le second n'efface pas le premier.
    expect(patches()[0]).toEqual({ deliveryChannel: 'email' });
    expect(patches()[1]).toEqual({ types: { Mue: false }, typeSchedules: { Mue: { time: '08:00', recurrence: 'daily' } } });
    expect(within(channel).getByRole('radio', { name: 'Par e-mail' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Mue/ })).not.toBeChecked();
  });

  it('un refus revient à la valeur gardée et le dit', async () => {
    start();
    api.routes['PATCH /users/me/notification-preferences'] = jsonResponse({ message: 'internal detail' }, 503);
    const channel = await screen.findByRole('region', { name: 'Comment vous prévenir' });
    fireEvent.click(within(channel).getByRole('radio', { name: 'Par e-mail' }));
    expect(await screen.findByText(/Ce réglage n’a pas été enregistré/)).toBeInTheDocument();
    expect(screen.queryByText(/internal detail/)).not.toBeInTheDocument();
    expect(within(channel).getByRole('radio', { name: 'Par notification' })).toBeChecked();
  });

  it('heures calmes : une heure à moitié saisie n’est pas envoyée', async () => {
    start();
    fireEvent.click(await screen.findByRole('checkbox', { name: /Ne pas me déranger la nuit/ }));
    await waitFor(() => expect(patches()).toEqual([{ quietHours: { start: '22:00', end: '08:00' } }]));
    const end = screen.getByLabelText('À');
    fireEvent.change(end, { target: { value: '' } });
    fireEvent.blur(end);
    fireEvent.change(end, { target: { value: '07:30' } });
    expect(patches()).toHaveLength(1);
    fireEvent.blur(end);
    await waitFor(() => expect(patches()[1]).toEqual({ quietHours: { start: '22:00', end: '07:30' } }));
  });

  it('un rappel personnel s’ajoute avec son nom et son rythme', async () => {
    start();
    fireEvent.click(await screen.findByRole('button', { name: 'Nouveau rappel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nouveau rappel' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(within(dialog).getByText('Donnez un nom à ce rappel.')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Ce qu’il faut vous rappeler/), { target: { value: 'Changer la lampe' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(patches()[0]).toEqual({
      types: { Mue: true, 'Changer la lampe': true },
      typeSchedules: { Mue: { time: '08:00', recurrence: 'daily' }, 'Changer la lampe': { time: '08:00', recurrence: 'daily' } },
    });
    expect(screen.getByRole('checkbox', { name: /Changer la lampe/ })).toBeChecked();
  });
});
