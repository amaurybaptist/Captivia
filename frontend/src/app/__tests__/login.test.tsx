import { fireEvent, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api';
import { takeFlash } from '@/lib/flash';
import { readParkedGuests } from '@/lib/parked-guests';
import { noteSessionEnd } from '@/lib/session-end';
import { renderFr } from '@/test-utils/render-fr';

jest.unmock('next-intl');

const apiLogin = jest.fn();
const apiLogout = jest.fn(() => Promise.resolve());
const getMyAnimals = jest.fn();
jest.mock('@/lib/api', () => {
  const actual = jest.requireActual('@/lib/api');
  return {
    ...actual,
    api: {
      login: (...args: unknown[]) => apiLogin(...args),
      logout: (...args: unknown[]) => apiLogout(...(args as [])),
      getMyAnimals: (...args: unknown[]) => getMyAnimals(...args),
    },
  };
});

const claimGuest = jest.fn();
jest.mock('@/lib/guest', () => ({
  ...jest.requireActual('@/lib/guest'),
  claimGuest: (...args: unknown[]) => claimGuest(...args),
}));

const push = jest.fn();
const replace = jest.fn();
const router = { push, replace };
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => router,
  usePathname: () => '/login',
  Link: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

const visit = (query = '') => window.history.replaceState(null, '', `/login${query}`);

const login = jest.fn();
let mockSession: { user: Record<string, unknown> | null; token: string | null } = { user: null, token: null };
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ ...mockSession, isLoading: false, login, logout: jest.fn() }),
}));

import LoginPage from '../[locale]/(auth)/login/page';

const SESSION = { accessToken: 'acc', refreshToken: 'ref', user: { id: 'u1', email: 'marie@example.com', locale: 'fr', isPremium: false } };
const GUEST = { user: { id: 'g1', email: null, isGuest: true, guestRetentionDays: 90 }, token: 'g-token' };

const fill = (email = 'marie@example.com', password = 'mot de passe long') => {
  fireEvent.change(screen.getByLabelText(/^E-mail/), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/^Mot de passe/), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
};

describe('connexion', () => {
  beforeEach(() => {
    [apiLogin, apiLogout, getMyAnimals, claimGuest, push, replace, login].forEach((mock) => mock.mockReset());
    apiLogin.mockResolvedValue(SESSION);
    apiLogout.mockResolvedValue(undefined);
    getMyAnimals.mockResolvedValue([{ id: 'a1', name: 'Rex' }]);
    mockSession = { user: null, token: null };
    visit();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('un refus garde le formulaire et ramène au mot de passe', async () => {
    apiLogin.mockRejectedValue(new ApiError(401, 'Invalid credentials'));
    renderFr(<LoginPage />);
    fill();
    expect(await screen.findByText('E-mail ou mot de passe incorrect')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Mot de passe/)).toHaveFocus());
    expect(login).not.toHaveBeenCalled();
  });

  it('champs vides ou adresse mal écrite : le message est sur le champ, rien n’est envoyé', async () => {
    renderFr(<LoginPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByText('Indiquez votre adresse e-mail.')).toBeInTheDocument();
    expect(screen.getByText('Indiquez votre mot de passe.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^E-mail/)).toHaveFocus());

    fill('marie@example', 'mot de passe long');
    expect(await screen.findByText('Cette adresse e-mail est incomplète ou mal écrite.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^E-mail/)).toHaveAttribute('aria-invalid', 'true');
    expect(apiLogin).not.toHaveBeenCalled();
  });

  it('revient à la page demandée, jamais vers un autre site', async () => {
    visit('?next=%2Fparametres%2Fcompte');
    const view = renderFr(<LoginPage />);
    fill();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/parametres/compte'));
    view.unmount();

    push.mockClear();
    visit('?next=https%3A%2F%2Fpirate.example');
    renderFr(<LoginPage />);
    fill();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/mes-animaux'));
  });

  it('dit pourquoi la session s’est terminée', async () => {
    noteSessionEnd('ended', { email: 'marie@example.com' });
    renderFr(<LoginPage />);
    expect(await screen.findByText('Votre session a pris fin')).toBeInTheDocument();
    expect(screen.getByText(/m•••@example\.com/)).toBeInTheDocument();
  });

  describe('depuis un carnet sans compte', () => {
    beforeEach(() => {
      mockSession = GUEST;
      localStorage.setItem('refreshToken', 'g-refresh');
    });

    it('l’animal rejoint le compte avant que la session change', async () => {
      claimGuest.mockResolvedValue([{ id: 'a1', name: 'Rex' }]);
      renderFr(<LoginPage />);
      expect(await screen.findByText('Rex vous suit')).toBeInTheDocument();
      fill();
      await waitFor(() => expect(login).toHaveBeenCalledWith('acc', SESSION.user, 'ref', { guestSettled: true }));
      expect(claimGuest).toHaveBeenCalledWith('acc', 'g-refresh');
      expect(claimGuest.mock.invocationCallOrder[0]).toBeLessThan(login.mock.invocationCallOrder[0]);
      expect(takeFlash()).toMatchObject({ key: 'guest.claimed', values: { name: 'Rex' } });
      expect(readParkedGuests()).toEqual([]);
    });

    it('compte plein : le choix est posé avant toute connexion ; ouvrir le compte garde le carnet ici', async () => {
      claimGuest.mockRejectedValue(new ApiError(403, 'limit', 'ANIMAL_LIMIT'));
      renderFr(<LoginPage />);
      await screen.findByText('Rex vous suit');
      fill();
      expect(await screen.findByRole('heading', { name: 'Rex ne tient pas encore dans ce compte' })).toBeInTheDocument();
      expect(login).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Ouvrir mon compte' }));
      expect(login).toHaveBeenCalledTimes(1);
      expect(readParkedGuests()).toMatchObject([{ refreshToken: 'g-refresh', animalName: 'Rex' }]);
      expect(takeFlash()).toMatchObject({ key: 'guest.parkedNoticeNamed' });
    });

    it('compte plein : la session de l’invité renouvelée pendant le choix est celle qui est gardée', async () => {
      claimGuest.mockRejectedValue(new ApiError(403, 'limit', 'ANIMAL_LIMIT'));
      localStorage.setItem('user', JSON.stringify(GUEST.user));
      renderFr(<LoginPage />);
      fill();
      const open = await screen.findByRole('button', { name: 'Ouvrir mon compte' });
      localStorage.setItem('refreshToken', 'g-refresh-2');
      fireEvent.click(open);
      expect(readParkedGuests()).toMatchObject([{ refreshToken: 'g-refresh-2' }]);
    });

    it('compte plein : rester sans compte referme la session du compte', async () => {
      claimGuest.mockRejectedValue(new ApiError(403, 'limit', 'ANIMAL_LIMIT'));
      renderFr(<LoginPage />);
      fill();
      fireEvent.click(await screen.findByRole('button', { name: 'Rester sans compte' }));
      expect(apiLogout).toHaveBeenCalledWith('ref');
      expect(login).not.toHaveBeenCalled();
      expect(push).toHaveBeenCalledWith('/mes-animaux');
    });

    it('rattachement impossible pour l’instant : connexion quand même, carnet mis de côté', async () => {
      claimGuest.mockRejectedValue(new TypeError('Failed to fetch'));
      renderFr(<LoginPage />);
      fill();
      await waitFor(() => expect(login).toHaveBeenCalled());
      expect(readParkedGuests()).toMatchObject([{ refreshToken: 'g-refresh' }]);
    });
  });
});
