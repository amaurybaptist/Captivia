import { fireEvent, screen } from '@testing-library/react';
import { renderFr } from '@/test-utils/render-fr';

jest.unmock('next-intl');

const getSubscription = jest.fn();
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: { getSubscription: (...args: unknown[]) => getSubscription(...args) },
}));

jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => '/parametres/abonnement',
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

let mockUser: Record<string, unknown>;
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser, token: 'tok', isLoading: false }) }));

import AbonnementPage from '../[locale]/(app)/parametres/abonnement/page';

const plan = (name: RegExp) => screen.getByRole('heading', { name }).closest('section, article, div[class*="rounded-card"]') as HTMLElement;

describe('page Abonnement', () => {
  beforeEach(() => {
    mockUser = { id: 'u1', email: 'a@b.fr', isPremium: true };
    getSubscription.mockReset();
  });

  it('une panne ne fait pas passer un abonné pour un compte gratuit', async () => {
    getSubscription.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ premium: true, isPremium: true, source: 'APPLE', status: 'ACTIVE' });
    renderFr(<AbonnementPage />);
    expect(await screen.findByText('L’état de votre abonnement n’a pas pu être vérifié.')).toBeInTheDocument();
    expect(screen.queryByText(/rien à payer/)).not.toBeInTheDocument();
    expect(screen.queryByText('Abonnement depuis l’application mobile')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Votre abonnement')).toBeInTheDocument();
    expect(screen.queryByText('L’état de votre abonnement n’a pas pu être vérifié.')).not.toBeInTheDocument();
  });

  it('Premium accordé par l’équipe : aucun rythme de paiement annoncé', async () => {
    getSubscription.mockResolvedValue({ premium: true, isPremium: true, source: 'MANUAL', plan: 'monthly', status: 'ACTIVE' });
    const view = renderFr(<AbonnementPage />);
    expect(await screen.findByText('Activation par l’équipe Captivia')).toBeInTheDocument();
    expect(screen.queryByText('Mensuel')).not.toBeInTheDocument();
    view.unmount();

    getSubscription.mockResolvedValue({ premium: true, isPremium: true, source: 'GOOGLE', plan: 'yearly', status: 'ACTIVE' });
    renderFr(<AbonnementPage />);
    expect(await screen.findByText('Annuel')).toBeInTheDocument();
  });

  it('abonnement terminé : ce qui reste, ce qui s’arrête, ce qui revient', async () => {
    mockUser = { ...mockUser, isPremium: false };
    getSubscription.mockResolvedValue({ premium: false, isPremium: false, source: 'APPLE', status: 'EXPIRED', currentPeriodEnd: '2026-05-04T10:00:00.000Z' });
    renderFr(<AbonnementPage />);
    expect(await screen.findByText('Votre abonnement a pris fin le 4 mai 2026.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ce qui reste' }).parentElement).toHaveTextContent('Tous vos animaux');
    expect(screen.getByRole('heading', { name: 'Ce qui s’arrête' }).parentElement).toHaveTextContent('QR code');
  });

  it.each([
    ['IN_GRACE_PERIOD', true],
    ['BILLING_ISSUE', false],
  ])('paiement refusé (%s) : où le régler, et jusqu’à quand Premium reste ouvert', async (status, premium) => {
    mockUser = { ...mockUser, isPremium: premium };
    getSubscription.mockResolvedValue({ premium, isPremium: premium, source: 'APPLE', status, currentPeriodEnd: '2026-05-04T10:00:00.000Z', manageUrl: 'https://apps.apple.com/account/subscriptions' });
    renderFr(<AbonnementPage />);
    expect(await screen.findByText(/Problème de paiement/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Gérer mon abonnement/ })[0]).toHaveAttribute('href', 'https://apps.apple.com/account/subscriptions');
    expect(!!screen.queryByText(/Premium reste ouvert jusqu’au 4 mai 2026/)).toBe(premium);
    expect(screen.queryByText(/a pris fin/)).not.toBeInTheDocument();
  });

  it('application pas encore publiée : une phrase, jamais un marqueur interne', async () => {
    mockUser = { ...mockUser, isPremium: false };
    getSubscription.mockResolvedValue({ premium: false, isPremium: false, source: null });
    const { container } = renderFr(<AbonnementPage />);
    expect(await screen.findByText('Premium arrivera avec l’application mobile')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/COMPL[ÉE]TER|App Store|Google Play/i);
    expect(plan(/^Gratuit$/)).toHaveTextContent('Votre formule');
  });
});
