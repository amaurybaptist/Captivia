import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const verifyEmail = jest.fn();
const confirmEmailChange = jest.fn();
const resendVerification = jest.fn();
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: {
    verifyEmail: (...args: unknown[]) => verifyEmail(...args),
    confirmEmailChange: (...args: unknown[]) => confirmEmailChange(...args),
    resendVerification: (...args: unknown[]) => resendVerification(...args),
  },
}));

let mockQuery = 'token=VERIF-TOKEN';
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const reloadUser = jest.fn(() => Promise.resolve(null));
const setUser = jest.fn();
let sessionUser: Record<string, unknown> | null = null;
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: sessionUser, token: sessionUser ? 'access-1' : null, setUser, reloadUser }),
}));

import { ApiError } from '@/lib/api';
import ConfirmEmailPage from '../[locale]/(auth)/confirmer-adresse/page';
import VerifyEmailPage from '../[locale]/(auth)/verifier-email/page';

beforeEach(() => {
  verifyEmail.mockReset().mockResolvedValue({ message: 'ok', emailVerified: true });
  confirmEmailChange.mockReset().mockResolvedValue({ email: 'neuve@ex.fr', alreadyConfirmed: false });
  resendVerification.mockReset().mockResolvedValue({ message: 'ok' });
  reloadUser.mockClear();
  setUser.mockReset();
  sessionUser = { id: 'u1', email: 'moi@ex.fr', locale: 'fr', isPremium: false, emailVerified: false };
  mockQuery = 'token=VERIF-TOKEN';
  sessionStorage.clear();
  window.history.replaceState(null, '', '/verifier-email?token=VERIF-TOKEN');
});

/** Revue frontend, constat 12 : le profil est relu, `emailVerified` n'est jamais forcé ici. */
describe('verifier-email page', () => {
  it('confirme, retire le jeton de l’adresse et relit le profil sans rien forcer', async () => {
    render(<VerifyEmailPage />);
    expect(await screen.findByRole('heading', { name: 'headingSuccess' })).toBeInTheDocument();
    expect(verifyEmail).toHaveBeenCalledWith('VERIF-TOKEN');
    expect(window.location.search).toBe('');
    // `reloadUser` applique la réponse de l'API : le lien peut concerner un autre compte.
    expect(reloadUser).toHaveBeenCalledTimes(1);
    expect(setUser).not.toHaveBeenCalled();
  });

  it('un lien déjà utilisé n’est pas une erreur', async () => {
    verifyEmail.mockResolvedValue({ message: 'ok', emailVerified: true, alreadyVerified: true });
    render(<VerifyEmailPage />);
    expect(await screen.findByRole('heading', { name: 'headingAlready' })).toBeInTheDocument();
  });

  it('page rechargée après la confirmation : toujours confirmée', () => {
    mockQuery = '';
    sessionUser = { ...sessionUser, emailVerified: true };
    render(<VerifyEmailPage />);
    expect(screen.getByRole('heading', { name: 'headingAlready' })).toBeInTheDocument();
    expect(verifyEmail).not.toHaveBeenCalled();
  });

  it('lien expiré, connecté : un nouveau lien se demande sur place', async () => {
    verifyEmail.mockRejectedValue(new ApiError(400, 'expired', 'VERIFICATION_LINK_INVALID'));
    render(<VerifyEmailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'resendNew' }));
    await waitFor(() => expect(resendVerification).toHaveBeenCalledWith('access-1'));
    expect(await screen.findByText('bannerSent')).toBeInTheDocument();
    expect(reloadUser).not.toHaveBeenCalled();
  });

  it('lien expiré, sans session : mène à la connexion', async () => {
    sessionUser = null;
    verifyEmail.mockRejectedValue(new ApiError(400, 'expired', 'VERIFICATION_LINK_INVALID'));
    render(<VerifyEmailPage />);
    expect(await screen.findByRole('link', { name: 'goToLogin' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('button', { name: 'resendNew' })).not.toBeInTheDocument();
  });

  it('API muette : le lien reste bon, on peut réessayer', async () => {
    verifyEmail.mockRejectedValueOnce(new Error('down'));
    render(<VerifyEmailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'retry' }));
    expect(await screen.findByRole('heading', { name: 'headingSuccess' })).toBeInTheDocument();
    expect(verifyEmail).toHaveBeenCalledTimes(2);
  });
});

describe('confirmer-adresse page', () => {
  beforeEach(() => {
    mockQuery = 'token=CHANGE.session';
    window.history.replaceState(null, '', '/confirmer-adresse?token=CHANGE.session');
  });

  it('change l’adresse, relit le profil et dit ce qui a été déconnecté', async () => {
    render(<ConfirmEmailPage />);
    expect(await screen.findByRole('heading', { name: 'doneHeading' })).toBeInTheDocument();
    expect(confirmEmailChange).toHaveBeenCalledWith('CHANGE.session');
    expect(window.location.search).toBe('');
    expect(screen.getByText('doneSessions')).toBeInTheDocument();
    expect(reloadUser).toHaveBeenCalled();
  });

  it.each([
    ['EMAIL_LINK_INVALID', 400, 'invalidHeading'],
    ['EMAIL_TAKEN', 409, 'takenHeading'],
  ])('%s : l’adresse n’a pas changé, et c’est dit', async (code, status, heading) => {
    confirmEmailChange.mockRejectedValue(new ApiError(status, 'x', code));
    render(<ConfirmEmailPage />);
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'goToAccount' })).toHaveAttribute('href', '/parametres/compte');
    expect(reloadUser).not.toHaveBeenCalled();
  });

  it('page rechargée après le changement : ne dit pas que rien n’a changé', async () => {
    const view = render(<ConfirmEmailPage />);
    await screen.findByRole('heading', { name: 'doneHeading' });
    view.unmount();
    mockQuery = '';
    render(<ConfirmEmailPage />);
    expect(await screen.findByRole('heading', { name: 'doneHeading' })).toBeInTheDocument();
    expect(confirmEmailChange).toHaveBeenCalledTimes(1);
  });

  it('API muette : réessayer avec le même lien', async () => {
    confirmEmailChange.mockRejectedValueOnce(new ApiError(503, 'x'));
    render(<ConfirmEmailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'retry' }));
    expect(await screen.findByRole('heading', { name: 'doneHeading' })).toBeInTheDocument();
  });
});
