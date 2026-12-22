import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '@/lib/api';
import { takeFlash } from '@/lib/flash';
import { parkGuest, readParkedGuests } from '@/lib/parked-guests';
import { renderFr } from '@/test-utils/render-fr';

jest.unmock('next-intl');

const mockApi = {
  getSessions: jest.fn(),
  revokeSession: jest.fn(),
  changeEmail: jest.fn(),
  changePassword: jest.fn(),
  updateProfile: jest.fn(),
  getSubscription: jest.fn(),
  getMyAnimals: jest.fn(),
  resendVerification: jest.fn(),
};
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), get api() { return mockApi; } }));

const deleteMyAccount = jest.fn();
jest.mock('@/lib/account-api', () => ({
  ...jest.requireActual('@/lib/account-api'),
  deleteMyAccount: (...args: unknown[]) => deleteMyAccount(...args),
}));

const claimGuest = jest.fn();
const resumeGuestSession = jest.fn();
jest.mock('@/lib/guest', () => ({
  ...jest.requireActual('@/lib/guest'),
  claimGuest: (...args: unknown[]) => claimGuest(...args),
  resumeGuestSession: (...args: unknown[]) => resumeGuestSession(...args),
}));

const syncPush = jest.fn(() => Promise.resolve());
jest.mock('@/lib/push-notifications', () => ({ syncExistingPushSubscription: (...args: unknown[]) => syncPush(...(args as [])) }));

const hardNavigate = jest.fn();
jest.mock('@/lib/hard-navigate', () => ({ hardNavigate: (...args: unknown[]) => hardNavigate(...args) }));

const router = { push: jest.fn(), replace: jest.fn() };
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => router,
  usePathname: () => '/parametres/compte',
  getPathname: ({ href, locale }: { href: string; locale: string }) => `/${locale}${href}`,
  Link: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

const session = { login: jest.fn(), logout: jest.fn(), logoutAll: jest.fn(), updateToken: jest.fn(), saveUser: jest.fn(), reloadUser: jest.fn() };
let mockUser: Record<string, unknown>;
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ ...session, user: mockUser, token: 'tok', isLoading: false }) }));

import ComptePage from '../[locale]/(app)/parametres/compte/page';

const ACCOUNT = { id: 'u1', email: 'marie@example.com', locale: 'fr', isPremium: false, emailVerified: true, createdAt: '2026-01-05T10:00:00Z' };
const device = (id: string, current = false, over: Record<string, unknown> = {}) => ({
  id,
  device: { os: 'windows', browser: 'firefox', app: false, ...over },
  lastActiveAt: '2026-03-02T10:00:00Z',
  current,
});
const card = (name: string) => within(screen.getByRole('region', { name }));

beforeEach(() => {
  [...Object.values(mockApi), ...Object.values(session), deleteMyAccount, claimGuest, resumeGuestSession, hardNavigate, router.push, router.replace, syncPush].forEach((m) =>
    m.mockReset(),
  );
  syncPush.mockResolvedValue(undefined);
  mockApi.getSessions.mockResolvedValue([device('s2'), device('s1', true, { os: 'ios', browser: null, app: true })]);
  mockApi.getSubscription.mockResolvedValue({ premium: false, isPremium: false, source: null });
  mockApi.getMyAnimals.mockResolvedValue([]);
  mockUser = ACCOUNT;
  localStorage.clear();
  sessionStorage.clear();
});

describe('profil', () => {
  it('montre l’adresse, son état et la date d’inscription', async () => {
    renderFr(<ComptePage />);
    const profile = card('Profil');
    expect(profile.getByText('marie@example.com')).toBeInTheDocument();
    expect(profile.getByText('Confirmée')).toBeInTheDocument();
    expect(profile.getByText('5 janvier 2026')).toBeInTheDocument();
    await screen.findByText('Application Captivia sur iPhone ou iPad');
  });

  it('change d’adresse avec le mot de passe, puis attend le lien', async () => {
    mockApi.changeEmail.mockResolvedValue({ pendingEmail: 'neuve@example.com' });
    renderFr(<ComptePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Changer d’adresse' }));
    fireEvent.change(screen.getByLabelText(/Nouvelle adresse e-mail/), { target: { value: ' neuve@example.com ' } });
    fireEvent.change(card('Profil').getByLabelText(/Mot de passe actuel/), { target: { value: 'secret secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le lien' }));
    expect(await screen.findByText('Lien envoyé à neuve@example.com')).toBeInTheDocument();
    expect(mockApi.changeEmail).toHaveBeenCalledWith('tok', 'neuve@example.com', 'secret secret');
    // Rien ne change avant l'ouverture du lien.
    expect(card('Profil').getByText('marie@example.com')).toBeInTheDocument();
  });

  it('adresse non confirmée : un seul envoi de lien à la fois à l’écran', async () => {
    mockUser = { ...ACCOUNT, emailVerified: false };
    renderFr(<ComptePage />);
    expect(card('Profil').getByRole('button', { name: 'Renvoyer le lien' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Changer d’adresse' }));
    expect(card('Profil').queryByRole('button', { name: 'Renvoyer le lien' })).toBeNull();
    fireEvent.click(card('Profil').getByRole('button', { name: 'Annuler' }));
    expect(card('Profil').getByRole('button', { name: 'Renvoyer le lien' })).toBeInTheDocument();
    await screen.findByText('Application Captivia sur iPhone ou iPad');
  });

  it('le focus suit : premier champ à l’ouverture, bouton retrouvé ensuite', async () => {
    mockApi.changeEmail.mockResolvedValue({ pendingEmail: 'neuve@example.com' });
    renderFr(<ComptePage />);
    const open = () => screen.getByRole('button', { name: 'Changer d’adresse' });
    fireEvent.click(open());
    await waitFor(() => expect(screen.getByLabelText(/Nouvelle adresse e-mail/)).toHaveFocus());
    fireEvent.click(card('Profil').getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(open()).toHaveFocus());

    fireEvent.click(open());
    fireEvent.change(screen.getByLabelText(/Nouvelle adresse e-mail/), { target: { value: 'neuve@example.com' } });
    fireEvent.change(card('Profil').getByLabelText(/Mot de passe actuel/), { target: { value: 'secret secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le lien' }));
    await screen.findByText('Lien envoyé à neuve@example.com');
    await waitFor(() => expect(open()).toHaveFocus());
  });

  it('adresse refusée par l’API : l’erreur est sur son champ', async () => {
    mockApi.changeEmail.mockRejectedValue(new ApiError(400, 'email must be an email'));
    renderFr(<ComptePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Changer d’adresse' }));
    const email = screen.getByLabelText(/Nouvelle adresse e-mail/);
    fireEvent.change(email, { target: { value: 'marie..x@example.com' } });
    fireEvent.change(card('Profil').getByLabelText(/Mot de passe actuel/), { target: { value: 'secret secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le lien' }));
    await waitFor(() => expect(email).toHaveAccessibleDescription(/incomplète ou mal écrite/));
    await waitFor(() => expect(email).toHaveFocus());
  });

  it('mauvais mot de passe : l’erreur est sur le bon champ', async () => {
    mockApi.changeEmail.mockRejectedValue(new ApiError(401, 'x', 'INVALID_PASSWORD'));
    renderFr(<ComptePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Changer d’adresse' }));
    fireEvent.change(screen.getByLabelText(/Nouvelle adresse e-mail/), { target: { value: 'neuve@example.com' } });
    const password = card('Profil').getByLabelText(/Mot de passe actuel/);
    fireEvent.change(password, { target: { value: 'faux' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le lien' }));
    expect(await screen.findByText('Mot de passe incorrect.')).toBeInTheDocument();
    await waitFor(() => expect(password).toHaveFocus());
  });

  it('la langue affichée est celle de la page, et le compte s’aligne sur demande', async () => {
    mockUser = { ...ACCOUNT, locale: 'de' };
    mockApi.updateProfile.mockResolvedValue({ ...ACCOUNT, locale: 'fr' });
    renderFr(<ComptePage />);
    expect(screen.getByLabelText(/^Langue/)).toHaveValue('fr');
    expect(screen.getByText('Langue de votre compte : allemand')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recevoir mes messages en français' }));
    await waitFor(() => expect(session.saveUser).toHaveBeenCalledWith(expect.objectContaining({ locale: 'fr' })));
    expect(mockApi.updateProfile).toHaveBeenCalledWith('tok', { locale: 'fr' });
  });

  it('choisir une langue l’enregistre, puis change la page, avec une confirmation à l’arrivée', async () => {
    mockApi.updateProfile.mockResolvedValue({ ...ACCOUNT, locale: 'es' });
    renderFr(<ComptePage />);
    fireEvent.change(screen.getByLabelText(/^Langue/), { target: { value: 'es' } });
    await waitFor(() => expect(hardNavigate).toHaveBeenCalledWith('/es/parametres/compte'));
    expect(takeFlash()).toMatchObject({ key: 'account.languageSaved' });
  });
});

describe('mot de passe', () => {
  const open = () => {
    renderFr(<ComptePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Modifier le mot de passe' }));
    fireEvent.change(card('Mot de passe').getByLabelText(/^Mot de passe actuel/), { target: { value: 'ancien ancien' } });
    fireEvent.change(card('Mot de passe').getByLabelText(/^Nouveau mot de passe/), { target: { value: 'nouveau nouveau' } });
    fireEvent.click(card('Mot de passe').getByRole('button', { name: 'Enregistrer' }));
  };

  it('adopte la nouvelle session et rétablit les notifications de cet appareil', async () => {
    mockApi.changePassword.mockResolvedValue({ message: 'ok', accessToken: 'new', refreshToken: 'r2' });
    open();
    await waitFor(() => expect(session.updateToken).toHaveBeenCalledWith('new', 'r2'));
    expect(syncPush).toHaveBeenCalledWith('new');
    expect(await screen.findByText(/Vos autres appareils ont été déconnectés/)).toBeInTheDocument();
    // Le formulaire a disparu : le focus revient au bouton qui l'avait ouvert.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Modifier le mot de passe' })).toHaveFocus());
  });

  it('place chaque refus sur son champ', async () => {
    mockApi.changePassword.mockRejectedValue(new ApiError(401, 'x', 'INVALID_PASSWORD'));
    open();
    expect(await screen.findByText('Mot de passe actuel incorrect.')).toBeInTheDocument();
    mockApi.changePassword.mockRejectedValue(new ApiError(400, 'x', 'WEAK_PASSWORD'));
    fireEvent.click(card('Mot de passe').getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText(/se devine trop vite/)).toBeInTheDocument();
  });
});

describe('appareils connectés', () => {
  it('cet appareil d’abord, les autres déconnectables un par un', async () => {
    mockApi.revokeSession.mockResolvedValue(undefined);
    renderFr(<ComptePage />);
    const list = await screen.findByRole('list', { name: 'Appareils connectés' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Application Captivia sur iPhone ou iPad');
    expect(rows[0]).toHaveTextContent('Cet appareil');
    expect(within(rows[0]).queryByRole('button')).not.toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('Dernière activité le 2 mars 2026');

    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Déconnecter : Firefox sur Windows' }));
    expect(await screen.findByText('Firefox sur Windows : déconnecté.')).toBeInTheDocument();
    expect(mockApi.revokeSession).toHaveBeenCalledWith('tok', 's2');
    await waitFor(() => expect(screen.getByText('Firefox sur Windows : déconnecté.')).toHaveFocus());
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  it('replie une longue liste', async () => {
    mockApi.getSessions.mockResolvedValue([device('me', true), ...Array.from({ length: 7 }, (_, i) => device(`s${i}`))]);
    renderFr(<ComptePage />);
    const list = await screen.findByRole('list', { name: 'Appareils connectés' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Voir 3 autres appareils' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(8);
  });

  it('une panne ne passe pas pour une liste vide', async () => {
    mockApi.getSessions.mockRejectedValueOnce(new Error('down'));
    renderFr(<ComptePage />);
    expect(await screen.findByText(/n’a pas pu être chargée/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Cet appareil')).toBeInTheDocument();
  });

  it('tout déconnecter se confirme, puis mène à la connexion', async () => {
    session.logoutAll.mockResolvedValue(undefined);
    renderFr(<ComptePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Déconnecter tous les appareils' }));
    expect(session.logoutAll).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tout déconnecter' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
  });
});

describe('suppression', () => {
  const openModal = async () => {
    renderFr(<ComptePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer mon compte' }));
    return within(await screen.findByRole('alertdialog'));
  };

  it('prévient qu’un abonnement du store continue, avec le lien pour l’arrêter', async () => {
    mockApi.getSubscription.mockResolvedValue({ premium: true, isPremium: true, source: 'APPLE', status: 'ACTIVE', manageUrl: 'https://apps.apple.com/account/subscriptions' });
    const modal = await openModal();
    expect(await modal.findByText('Votre abonnement App Store n’est pas compris')).toBeInTheDocument();
    expect(modal.getByRole('link', { name: /Gérer mon abonnement/ })).toHaveAttribute('href', 'https://apps.apple.com/account/subscriptions');
  });

  it('ne parle pas d’abonnement à qui n’en a pas', async () => {
    const modal = await openModal();
    await act(async () => undefined);
    expect(modal.queryByText(/abonnement/i)).not.toBeInTheDocument();
  });

  it('état inconnu : prévient, sans bloquer la suppression', async () => {
    mockApi.getSubscription.mockRejectedValue(new Error('down'));
    const modal = await openModal();
    expect(await modal.findByText(/Abonné par l’App Store ou Google Play/)).toBeInTheDocument();
    expect(modal.getByRole('button', { name: 'Supprimer définitivement' })).toBeEnabled();
  });

  it('mauvais mot de passe : dit sur le champ, le compte reste', async () => {
    const { AccountApiError } = jest.requireActual('@/lib/account-api');
    deleteMyAccount.mockRejectedValue(new AccountApiError('x', 401, 'INVALID_PASSWORD'));
    const modal = await openModal();
    fireEvent.change(modal.getByLabelText(/mot de passe/i, { selector: 'input' }), { target: { value: 'faux' } });
    fireEvent.click(modal.getByRole('button', { name: 'Supprimer définitivement' }));
    expect(await modal.findByText('Mot de passe incorrect.')).toBeInTheDocument();
    expect(session.logout).not.toHaveBeenCalled();
  });

  it('une fois supprimé : confirmation à l’accueil, pas d’écran de connexion', async () => {
    deleteMyAccount.mockResolvedValue(undefined);
    const modal = await openModal();
    fireEvent.change(modal.getByLabelText(/mot de passe/i, { selector: 'input' }), { target: { value: 'secret secret' } });
    fireEvent.click(modal.getByRole('button', { name: 'Supprimer définitivement' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(session.logout).toHaveBeenCalled();
    expect(takeFlash()).toMatchObject({ key: 'account.deletedNotice' });
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('carnet sans compte gardé sur l’appareil', () => {
  beforeEach(() => parkGuest('g-refresh', 'Rex'));

  it('se rattache au compte', async () => {
    claimGuest.mockResolvedValue([{ id: 'a1', name: 'Rex' }]);
    renderFr(<ComptePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rattacher à ce compte' }));
    expect(await screen.findByText('Rex : carnet rattaché à votre compte.')).toBeInTheDocument();
    expect(claimGuest).toHaveBeenCalledWith('tok', 'g-refresh');
    expect(readParkedGuests()).toEqual([]);
  });

  it('formule pleine : le carnet reste là, avec le chemin vers les formules', async () => {
    claimGuest.mockRejectedValue(new ApiError(403, 'x', 'ANIMAL_LIMIT'));
    renderFr(<ComptePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rattacher à ce compte' }));
    expect(await screen.findByRole('link', { name: 'Voir les formules' })).toHaveAttribute('href', '/parametres/abonnement');
    expect(readParkedGuests()).toHaveLength(1);
  });

  it('déjà effacé côté API : on le dit, et on n’y revient plus', async () => {
    claimGuest.mockRejectedValue(new ApiError(400, 'x', 'GUEST_SESSION_INVALID'));
    renderFr(<ComptePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rattacher à ce compte' }));
    expect(await screen.findByText(/^Ce carnet n’attend plus ici/)).toBeInTheDocument();
    expect(readParkedGuests()).toEqual([]);
  });

  it('à rouvrir mais déjà effacé : on le dit au lieu de faire disparaître la carte, et le compte reste ouvert', async () => {
    resumeGuestSession.mockRejectedValue(new ApiError(401, 'x'));
    renderFr(<ComptePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Quitter ce compte et l’ouvrir' }));
    expect(await screen.findByText(/^Ce carnet n’attend plus ici/)).toBeInTheDocument();
    expect(session.logout).not.toHaveBeenCalled();
  });

  it('se rouvre : le compte n’est quitté qu’une fois la session obtenue', async () => {
    resumeGuestSession.mockResolvedValue({ accessToken: 'a', refreshToken: 'r', user: { id: 'g1', isGuest: true } });
    renderFr(<ComptePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Quitter ce compte et l’ouvrir' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/mes-animaux'));
    expect(session.logout.mock.invocationCallOrder[0]).toBeGreaterThan(resumeGuestSession.mock.invocationCallOrder[0]);
    expect(session.login).toHaveBeenCalledWith('a', { id: 'g1', isGuest: true }, 'r', { guestSettled: true });
    expect(readParkedGuests()).toEqual([]);
  });
});

describe('invité', () => {
  beforeEach(() => {
    mockUser = { id: 'g1', email: null, isGuest: true, locale: 'fr', isPremium: false, guestRetentionDays: 90, createdAt: '2026-01-05T10:00:00Z' };
  });

  it('voit la durée de conservation et les textes légaux, jamais un bouton de déconnexion', async () => {
    renderFr(<ComptePage />);
    await act(async () => undefined);
    expect(screen.getByText(/effacé après 90 jours sans utilisation/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Politique de confidentialité' })).toHaveAttribute('href', '/confidentialite');
    expect(screen.queryByRole('button', { name: /Déconnexion|Déconnecter/ })).not.toBeInTheDocument();
    expect(mockApi.getSessions).not.toHaveBeenCalled();
  });

  it('efface ses données sans mot de passe', async () => {
    deleteMyAccount.mockResolvedValue(undefined);
    renderFr(<ComptePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Effacer mes données' }));
    const modal = within(await screen.findByRole('alertdialog'));
    fireEvent.click(modal.getByRole('button', { name: 'Supprimer définitivement' }));
    await waitFor(() => expect(deleteMyAccount).toHaveBeenCalledWith('tok', undefined));
    expect(takeFlash()).toMatchObject({ key: 'account.deletedNoticeGuest' });
  });
});
