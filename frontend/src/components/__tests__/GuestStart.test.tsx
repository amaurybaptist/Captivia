import { fireEvent, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api';
import { parkGuest, readParkedGuests } from '@/lib/parked-guests';
import { noteSessionEnd } from '@/lib/session-end';
import { renderFr } from '@/test-utils/render-fr';

jest.unmock('next-intl');

const startGuestSession = jest.fn();
const resumeGuestSession = jest.fn();
jest.mock('@/lib/guest', () => ({
  ...jest.requireActual('@/lib/guest'),
  startGuestSession: (...args: unknown[]) => startGuestSession(...args),
  resumeGuestSession: (...args: unknown[]) => resumeGuestSession(...args),
}));

const push = jest.fn();
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => ({ push }),
  usePathname: () => '/',
  Link: ({ href, children, onClick, className }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a
      href={href}
      className={className}
      onClick={(e) => {
        onClick?.(e);
        // jsdom ne navigue pas : on garde seulement la trace d'une navigation normale.
        if (!e.defaultPrevented) push(`lien:${href}`);
        e.preventDefault();
      }}
    >
      {children}
    </a>
  ),
}));

const session = { login: jest.fn(), logout: jest.fn() };
let mockUser: Record<string, unknown> | null = null;
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ ...session, user: mockUser, token: null, isLoading: false }) }));

import { GuestEntry } from '../guest/GuestEntry';
import { StartGuestLink } from '../guest/StartGuestLink';

const SESSION = { accessToken: 'g', refreshToken: 'gr', user: { id: 'g1', email: null, isGuest: true } };

beforeEach(() => {
  [startGuestSession, resumeGuestSession, push, session.login, session.logout].forEach((m) => m.mockReset());
  startGuestSession.mockResolvedValue(SESSION);
  mockUser = null;
  localStorage.clear();
  sessionStorage.clear();
});

describe('« Commencer gratuitement »', () => {
  const click = (init?: MouseEventInit) => {
    renderFr(<StartGuestLink>Commencer</StartGuestLink>);
    const link = screen.getByRole('link', { name: 'Commencer' });
    expect(link).toHaveAttribute('href', '/mes-animaux');
    fireEvent.click(link, init);
  };

  it('ne crée rien à l’affichage', () => {
    renderFr(<StartGuestLink>Commencer</StartGuestLink>);
    expect(startGuestSession).not.toHaveBeenCalled();
  });

  it('au clic, ouvre la session sans compte puis l’ajout de l’animal', async () => {
    click();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/mes-animaux'));
    expect(session.login).toHaveBeenCalledWith('g', SESSION.user, 'gr');
  });

  it('limite atteinte : l’écran d’entrée prend le relais', async () => {
    startGuestSession.mockRejectedValue(new ApiError(429, 'x'));
    click();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/mes-animaux'));
    expect(session.login).not.toHaveBeenCalled();
  });

  it.each([
    ['déjà connecté', () => { mockUser = { id: 'u1' }; }, undefined],
    ['session qui vient de finir', () => noteSessionEnd('ended', { email: 'a@b.fr' }), undefined],
    ['carnet gardé sur l’appareil', () => parkGuest('r', 'Rex'), undefined],
    ['ouverture dans un nouvel onglet', () => undefined, { ctrlKey: true }],
  ])('%s : simple lien, aucune session créée', (_name, prepare, init) => {
    prepare();
    click(init);
    expect(push).toHaveBeenCalledWith('lien:/mes-animaux');
    expect(startGuestSession).not.toHaveBeenCalled();
  });
});

describe('écran d’entrée', () => {
  it('nouveau venu : l’essai passe devant', () => {
    renderFr(<GuestEntry />);
    expect(screen.getByRole('heading', { name: 'Commencez le carnet de votre animal' })).toBeInTheDocument();
    expect(screen.getByText('Pour tous vos compagnons')).toBeInTheDocument();
    const banner = screen.getByTestId('guest-welcome-banner');
    expect([...banner.querySelectorAll('svg')].map((svg) => svg.dataset.animalIllustration)).toEqual([
      'dog', 'gecko', 'bird', 'fish',
    ]);
    for (const svg of banner.querySelectorAll('svg')) {
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg).toHaveAttribute('focusable', 'false');
    }
    expect(banner.querySelector('img')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Essayer sans compte' }).className).toContain('bg-accent');
  });

  it('session terminée : la raison d’abord, puis « Se reconnecter »', () => {
    noteSessionEnd('ended', { email: 'marie@example.com' });
    renderFr(<GuestEntry />);
    expect(screen.getByText('Votre session a pris fin')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Se reconnecter' }).className).toContain('bg-accent');
    expect(screen.getByRole('button', { name: 'Essayer sans compte' }).className).not.toContain('bg-accent ');
  });

  it('rouvre un carnet sans compte gardé sur l’appareil', async () => {
    parkGuest('g-refresh', 'Rex');
    resumeGuestSession.mockResolvedValue(SESSION);
    const onStarted = jest.fn();
    renderFr(<GuestEntry onStarted={onStarted} />);
    expect(screen.getByText('Le carnet de Rex vous attend ici')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Le rouvrir' }));
    await waitFor(() => expect(onStarted).toHaveBeenCalled());
    expect(resumeGuestSession).toHaveBeenCalledWith('g-refresh');
    expect(readParkedGuests()).toEqual([]);
  });

  it('carnet effacé entre-temps : le dit et l’oublie ; panne passagère : le garde', async () => {
    parkGuest('g-refresh', 'Rex');
    resumeGuestSession.mockRejectedValueOnce(new Error('down'));
    renderFr(<GuestEntry />);
    fireEvent.click(screen.getByRole('button', { name: 'Le rouvrir' }));
    expect(await screen.findByText(/Le carnet est intact/)).toBeInTheDocument();
    expect(readParkedGuests()).toHaveLength(1);

    resumeGuestSession.mockRejectedValueOnce(new ApiError(401, 'x'));
    fireEvent.click(screen.getByRole('button', { name: 'Le rouvrir' }));
    expect(await screen.findByText(/^Ce carnet n’attend plus ici/)).toBeInTheDocument();
    expect(readParkedGuests()).toEqual([]);
  });
});
