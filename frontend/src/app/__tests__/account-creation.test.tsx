import { fireEvent, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api';
import { renderFr } from '@/test-utils/render-fr';

jest.unmock('next-intl');

const register = jest.fn();
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: { register: (...args: unknown[]) => register(...args), getMyAnimals: jest.fn(() => Promise.resolve([])) },
}));

const upgradeGuestAccount = jest.fn();
jest.mock('@/lib/guest', () => ({
  ...jest.requireActual('@/lib/guest'),
  upgradeGuestAccount: (...args: unknown[]) => upgradeGuestAccount(...args),
}));

const push = jest.fn();
const router = { push, replace: jest.fn() };
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => router,
  usePathname: () => '/register',
  Link: ({ href, children, onClick }: { href: string; children: React.ReactNode; onClick?: () => void }) => (
    <a href={href} onClick={(e) => { e.preventDefault(); onClick?.(); }}>{children}</a>
  ),
}));
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

const login = jest.fn();
let mockSession: { user: Record<string, unknown> | null; token: string | null } = { user: null, token: null };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ ...mockSession, isLoading: false, login, logout: jest.fn() }) }));

import RegisterPage from '../[locale]/(auth)/register/page';
import SaveGuestDataPage from '../[locale]/(auth)/sauvegarder/page';

const consent = () => screen.getAllByRole('checkbox').forEach((box) => fireEvent.click(box));
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe.each([
  ['inscription', () => <RegisterPage />, register, 'Créer mon compte', null],
  ['conversion d’un invité', () => <SaveGuestDataPage />, upgradeGuestAccount, 'Créer mon compte', { id: 'g1', email: null, isGuest: true, guestRetentionDays: 90 }],
] as const)('%s', (_name, page, call, submit, user) => {
  beforeEach(() => {
    [register, upgradeGuestAccount, push, login].forEach((mock) => mock.mockReset());
    mockSession = user ? { user, token: 'g-token' } : { user: null, token: null };
    sessionStorage.clear();
    localStorage.clear();
  });

  it('une seule saisie du mot de passe, que l’on peut relire', () => {
    renderFr(page());
    const field = screen.getByLabelText(/^Mot de passe/);
    expect(field).toHaveAttribute('type', 'password');
    expect(screen.queryByLabelText(/Confirmer/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Afficher le mot de passe' }));
    expect(field).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Masquer le mot de passe' }));
    expect(field).toHaveAttribute('type', 'password');
  });

  it('place le focus sur le premier champ à corriger', async () => {
    renderFr(page());
    fireEvent.click(screen.getByRole('button', { name: submit }));
    await waitFor(() => expect(screen.getByLabelText(/^E-mail/)).toHaveFocus());
    expect(call).not.toHaveBeenCalled();

    type(/^E-mail/, 'marie@example.com');
    type(/^Mot de passe/, 'court');
    fireEvent.click(screen.getByRole('button', { name: submit }));
    await waitFor(() => expect(screen.getByLabelText(/^Mot de passe/)).toHaveFocus());
    expect(screen.getByText('Trop court : 10 caractères au minimum.')).toBeInTheDocument();
  });

  it('adresse déjà prise : propose de se connecter, adresse reprise', async () => {
    call.mockRejectedValue(new ApiError(409, 'Conflict'));
    renderFr(page());
    type(/^E-mail/, 'marie@example.com');
    type(/^Mot de passe/, 'trois mots simples');
    consent();
    fireEvent.click(screen.getByRole('button', { name: submit }));

    expect(await screen.findByText('Un compte existe déjà avec cette adresse e-mail.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Se connecter à ce compte' }));
    expect(sessionStorage.getItem('captivia.loginEmail')).toBe('marie@example.com');
  });

  it('adresse refusée par l’API : l’erreur est sur le champ', async () => {
    call.mockRejectedValue(new ApiError(400, 'email must be an email'));
    renderFr(page());
    type(/^E-mail/, 'marie..x@example.com');
    type(/^Mot de passe/, 'trois mots simples');
    consent();
    fireEvent.click(screen.getByRole('button', { name: submit }));
    expect(await screen.findByText('Cette adresse e-mail est incomplète ou mal écrite.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^E-mail/)).toHaveFocus());
  });

  it('mot de passe trop courant : l’erreur est sur le champ', async () => {
    call.mockRejectedValue(new ApiError(400, 'Weak', 'WEAK_PASSWORD'));
    renderFr(page());
    type(/^E-mail/, 'marie@example.com');
    type(/^Mot de passe/, '1234567890');
    consent();
    fireEvent.click(screen.getByRole('button', { name: submit }));
    expect(await screen.findByText(/se devine trop vite/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mot de passe/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('limite de débit : la vraie raison, pas une erreur vague', async () => {
    call.mockRejectedValue(new ApiError(429, 'Too many'));
    renderFr(page());
    type(/^E-mail/, 'marie@example.com');
    type(/^Mot de passe/, 'trois mots simples');
    consent();
    fireEvent.click(screen.getByRole('button', { name: submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Trop de/);
  });
});

it('l’invité sait quand son carnet serait effacé', () => {
  mockSession = { user: { id: 'g1', email: null, isGuest: true, guestRetentionDays: 45 }, token: 't' };
  renderFr(<SaveGuestDataPage />);
  expect(screen.getByText(/effacé après 45 jours sans utilisation/)).toBeInTheDocument();
});
