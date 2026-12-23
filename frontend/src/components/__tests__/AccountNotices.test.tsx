import { fireEvent, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api';
import { setFlash } from '@/lib/flash';
import { TERMS_VERSION } from '@/lib/terms';
import { renderFr } from '@/test-utils/render-fr';

jest.unmock('next-intl');

const acceptTerms = jest.fn();
const resendVerification = jest.fn();
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: {
    acceptTerms: (...args: unknown[]) => acceptTerms(...args),
    resendVerification: (...args: unknown[]) => resendVerification(...args),
  },
}));

const push = jest.fn();
let mockPath = '/mes-animaux';
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => ({ push }),
  usePathname: () => mockPath,
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const saveUser = jest.fn();
let mockUser: Record<string, unknown> | null;
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, token: 'tok', isLoading: false, saveUser, reloadUser: jest.fn() }),
}));

import { EmailVerificationBanner } from '../EmailVerificationBanner';

const ACCOUNT = { id: 'u1', email: 'marie@example.com', locale: 'fr', isPremium: false, emailVerified: true };

beforeEach(() => {
  acceptTerms.mockReset();
  resendVerification.mockReset().mockResolvedValue({ message: 'ok' });
  push.mockReset();
  saveUser.mockReset();
  sessionStorage.clear();
  localStorage.clear();
  mockUser = ACCOUNT;
  mockPath = '/mes-animaux';
});

describe('bandeau du compte', () => {
  it('rien à dire : rien à l’écran', () => {
    const { container } = renderFr(<EmailVerificationBanner />);
    expect(container.textContent).toBe('');
  });

  it('conditions modifiées : se lisent, s’acceptent ou se remettent à plus tard', async () => {
    mockUser = { ...ACCOUNT, termsOutdated: true };
    acceptTerms.mockResolvedValue({ ...ACCOUNT, termsOutdated: false });
    renderFr(<EmailVerificationBanner />);
    expect(screen.getByRole('link', { name: /conditions d’utilisation/ })).toHaveAttribute('href', '/cgu');
    expect(screen.getByRole('button', { name: 'Plus tard' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'J’accepte' }));
    await waitFor(() => expect(saveUser).toHaveBeenCalledWith(expect.objectContaining({ termsOutdated: false })));
    expect(acceptTerms).toHaveBeenCalledWith('tok', TERMS_VERSION);
    expect(await screen.findByText('Votre accord est enregistré.')).toBeInTheDocument();
  });

  it('« Plus tard » le masque sans rien enregistrer', () => {
    mockUser = { ...ACCOUNT, termsOutdated: true };
    renderFr(<EmailVerificationBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(screen.queryByRole('button', { name: 'J’accepte' })).not.toBeInTheDocument();
    expect(acceptTerms).not.toHaveBeenCalled();
  });

  it('n’accepte jamais une version qui n’est pas celle affichée', async () => {
    mockUser = { ...ACCOUNT, termsOutdated: true };
    acceptTerms.mockRejectedValue(new ApiError(409, 'x', 'TERMS_VERSION_MISMATCH'));
    renderFr(<EmailVerificationBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'J’accepte' }));
    expect(await screen.findByText(/Rechargez la page pour la lire/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'J’accepte' })).not.toBeInTheDocument();
  });

  it('adresse à confirmer : renvoi du lien sur place, une seule bande à la fois', async () => {
    mockUser = { ...ACCOUNT, emailVerified: false, termsOutdated: true };
    const view = renderFr(<EmailVerificationBanner />);
    expect(screen.queryByRole('button', { name: 'Renvoyer le lien' })).not.toBeInTheDocument();
    mockUser = { ...ACCOUNT, emailVerified: false };
    view.rerender(<EmailVerificationBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Renvoyer le lien' }));
    expect(await screen.findByText(/E-mail envoyé/)).toBeInTheDocument();
    expect(resendVerification).toHaveBeenCalledWith('tok');
  });

  it('page Compte : l’état de l’adresse y est déjà, pas de bande en double', () => {
    mockUser = { ...ACCOUNT, emailVerified: false };
    mockPath = '/parametres/compte';
    const { container } = renderFr(<EmailVerificationBanner />);
    expect(container.textContent).toBe('');
  });

  it('affiche une fois le message laissé avant un changement de page', () => {
    setFlash({ key: 'guest.claimed', values: { name: 'Rex' } });
    const view = renderFr(<EmailVerificationBanner />);
    expect(screen.getByRole('status')).toHaveTextContent('Rex : carnet rattaché à votre compte.');
    mockPath = '/parametres';
    view.rerender(<EmailVerificationBanner />);
    expect(screen.queryByText(/carnet rattaché/)).not.toBeInTheDocument();
  });

  it('arrivée au milieu d’une page longue : le message, en haut, est ramené à l’écran', () => {
    const scrollTo = jest.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    Object.defineProperty(window, 'scrollY', { value: 671, configurable: true });
    setFlash({ key: 'account.deletedNotice' });
    renderFr(<EmailVerificationBanner />);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    scrollTo.mockRestore();
  });

  it('CARNET-21 : la confirmation d’une suppression survit au retour à la liste', () => {
    mockPath = '/mes-animaux/liste';
    setFlash({ key: 'animals.remove.done', values: { name: 'Kaa' } });
    renderFr(<EmailVerificationBanner />);
    expect(screen.getByText('Le carnet de Kaa a été supprimé.')).toBeInTheDocument();
  });
});
