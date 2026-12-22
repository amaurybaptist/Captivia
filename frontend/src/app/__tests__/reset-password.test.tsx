import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const resetPassword = jest.fn();
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: { resetPassword: (...args: unknown[]) => resetPassword(...args) },
}));

let mockQuery = 'token=SECRET-TOKEN';
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

// La page utilise la navigation localisée de next-intl (ESM, non chargeable sous jest).
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const reloadUser = jest.fn(() => Promise.resolve(null));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: null, reloadUser }) }));

import { ApiError } from '@/lib/api';
import ResetPasswordPage from '../[locale]/(auth)/reset-password/page';

const submit = (container: HTMLElement, password: string) => {
  // Une seule saisie : le mot de passe peut être relu (bouton « Afficher »), plus de confirmation.
  const fields = container.querySelectorAll('input[type="password"]');
  expect(fields).toHaveLength(1);
  fireEvent.change(fields[0], { target: { value: password } });
  fireEvent.submit(container.querySelector('form')!);
};

describe('reset-password page', () => {
  beforeEach(() => {
    resetPassword.mockReset();
    resetPassword.mockResolvedValue({ message: 'ok' });
    mockQuery = 'token=SECRET-TOKEN';
    window.history.replaceState(null, '', '/reset-password?token=SECRET-TOKEN');
  });

  it("retire le token de l'URL mais l'utilise toujours à la soumission", async () => {
    const { container } = render(<ResetPasswordPage />);

    await waitFor(() => expect(window.location.search).toBe(''));
    expect(window.location.href).not.toContain('SECRET-TOKEN');

    submit(container, 'a-valid-password-1');

    await waitFor(() => expect(resetPassword).toHaveBeenCalledWith('SECRET-TOKEN', 'a-valid-password-1'));
    // Le reset révoque aussi le lien calendrier et le push : l'utilisateur en est informé.
    expect(await screen.findByText('sessions.accessRevokedNotice')).toBeInTheDocument();
  });

  it('après le succès, plus de formulaire : la suite est de se connecter', async () => {
    const { container } = render(<ResetPasswordPage />);
    submit(container, 'a-valid-password-1');
    // Le bouton d'envoi a disparu : sans focus sur le titre, le résultat n'est pas annoncé.
    expect(await screen.findByRole('heading', { name: 'auth.resetDoneHeading' })).toHaveFocus();
    expect(container.querySelector('form')).toBeNull();
    // Session de cet appareil close par la réinitialisation : relue, donc refermée ici aussi.
    expect(reloadUser).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'auth.loginButton' })).toHaveAttribute('href', '/login');
  });

  it('refuse un mot de passe de moins de 10 caractères', async () => {
    const { container } = render(<ResetPasswordPage />);
    submit(container, '123456789');
    expect(await screen.findByText('auth.passwordMin')).toBeInTheDocument();
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('distingue un mot de passe refusé d’un lien périmé', async () => {
    resetPassword.mockRejectedValue(new ApiError(400, 'weak', 'WEAK_PASSWORD'));
    const { container, unmount } = render(<ResetPasswordPage />);
    submit(container, '1234567890');
    expect(await screen.findByText('auth.passwordWeak')).toBeInTheDocument();
    expect(container.querySelector('form')).not.toBeNull();
    unmount();

    resetPassword.mockRejectedValue(new ApiError(400, 'expired', 'RESET_LINK_INVALID'));
    const second = render(<ResetPasswordPage />);
    submit(second.container, 'a-valid-password-1');
    expect(await screen.findByRole('heading', { name: 'auth.resetInvalidHeading' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'auth.resetRequestNew' })).toHaveAttribute('href', '/forgot-password');
  });

  it('sans jeton : demande un nouveau lien au lieu d’un formulaire inutilisable', () => {
    mockQuery = '';
    const { container } = render(<ResetPasswordPage />);
    expect(container.querySelector('form')).toBeNull();
    expect(screen.getByRole('heading', { name: 'auth.resetInvalidHeading' })).toBeInTheDocument();
  });
});
