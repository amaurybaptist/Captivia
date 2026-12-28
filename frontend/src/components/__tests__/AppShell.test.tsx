import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { usePathname } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { AppShell, APP_DESTINATIONS } from '../AppShell';

jest.mock('@/i18n/navigation', () => ({
  usePathname: jest.fn(() => '/agenda'),
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));
let mockAvailability: 'unknown' | 'available' | 'unavailable' = 'unknown';
const mockCommunity = jest.fn<typeof mockAvailability, [boolean]>(() => mockAvailability);
jest.mock('@/components/community/useCommunityAvailability', () => ({
  useCommunityAvailability: (probe: boolean) => mockCommunity(probe),
}));

const mockedAuth = useAuth as jest.Mock;
const logout = jest.fn();

beforeEach(() => {
  mockAvailability = 'unknown';
  (usePathname as jest.Mock).mockReturnValue('/agenda');
  logout.mockReset();
  mockCommunity.mockClear();
});

describe('AppShell', () => {
  const railAndTabs = () => ({
    rail: screen.getByRole('navigation', { name: 'home.mainNavigation' }),
    tabbar: screen.getByRole('navigation', { name: 'home.mobileNavigation' }),
  });
  const hrefs = (nav: HTMLElement) => within(nav).getAllByRole('link').map((link) => link.getAttribute('href'));

  it('connecté : menu, thème et loupe restent accessibles sans raccourci Compte', () => {
    mockedAuth.mockReturnValue({ user: { email: 'smoke@captivia.test' }, isLoading: false, logout });
    render(<AppShell>…</AppShell>);
    const banner = screen.getByRole('banner');
    expect(within(banner).queryByRole('link', { name: 'nav.account' })).not.toBeInTheDocument();
    expect(within(banner).getByRole('button', { name: 'settings.themeToggle' })).toBeInTheDocument();
    expect(within(banner).getByRole('button', { name: 'home.openMenu' })).toBeInTheDocument();
    expect(within(banner).getByRole('button', { name: 'nav.quick.search' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'home.openMenu' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'nav.quick.search' })).toHaveLength(2);
  });

  it('communauté fermée : cinq emplacements stables, Compte dans le rail et Communauté annoncée', () => {
    mockedAuth.mockReturnValue({ user: { email: 'smoke@captivia.test' }, isLoading: false, logout });
    render(
      <AppShell>
        <h1>Agenda</h1>
      </AppShell>,
    );
    const { rail, tabbar } = railAndTabs();
    expect(hrefs(tabbar)).toEqual(['/mes-animaux', '/agenda', '/especes', '/magasin']);
    expect(within(tabbar).getAllByRole('listitem')).toHaveLength(5);
    expect(within(tabbar).getByText('nav.community').parentElement).toHaveAttribute('aria-disabled', 'true');
    expect(within(tabbar).getByText('nav.soon')).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).queryByRole('link', { name: 'nav.account' })).not.toBeInTheDocument();
    // Communauté : « bientôt » dans le rail tant que l'API n'a pas confirmé le volet.
    expect(within(rail).getAllByRole('listitem')).toHaveLength(APP_DESTINATIONS.length);
    expect(hrefs(rail)).toEqual(['/mes-animaux', '/agenda', '/especes', '/veterinaires', '/magasin', '/parametres']);
    expect(within(rail).getByRole('link', { name: 'nav.today' })).toHaveAttribute('href', '/mes-animaux');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(within(screen.getByRole('main')).getByRole('heading', { name: 'Agenda' })).toBeInTheDocument();
  });

  it('communauté ouverte : accès en bas sans déplacer le Magasin', () => {
    mockAvailability = 'available';
    mockedAuth.mockReturnValue({ user: { email: 'smoke@captivia.test' }, isLoading: false, logout });
    render(<AppShell>…</AppShell>);
    const { rail, tabbar } = railAndTabs();
    expect(hrefs(tabbar)).toEqual(['/mes-animaux', '/agenda', '/especes', '/magasin', '/communaute']);
    expect(hrefs(rail)).toEqual(['/mes-animaux', '/agenda', '/especes', '/veterinaires', '/magasin', '/communaute', '/parametres']);
  });

  it('/veterinaires : destination active du rail, sans retirer les cinq onglets mobiles', () => {
    mockedAuth.mockReturnValue({ user: { email: 'a@b.c' }, isLoading: false, logout });
    (usePathname as jest.Mock).mockReturnValue('/veterinaires');
    render(<AppShell>…</AppShell>);
    expect(screen.getByRole('link', { name: 'nav.vets', current: 'page' })).toHaveAttribute('href', '/veterinaires');
    expect(within(railAndTabs().tabbar).getAllByRole('listitem')).toHaveLength(5);
  });

  it('/magasin : son onglet est actif', () => {
    mockedAuth.mockReturnValue({ user: { email: 'a@b.c' }, isLoading: false, logout });
    (usePathname as jest.Mock).mockReturnValue('/magasin');
    render(<AppShell>…</AppShell>);
    expect(screen.getAllByRole('link', { current: 'page' }).map((link) => link.getAttribute('href'))).toEqual(['/magasin', '/magasin']);
  });

  it.each(['/habitat', '/guides', '/jeu', '/dangers', '/especes'])('%s : la rubrique Espèces est active', (path) => {
    mockedAuth.mockReturnValue({ user: null, isLoading: false, logout });
    (usePathname as jest.Mock).mockReturnValue(path);
    render(<AppShell>…</AppShell>);
    const hrefs = screen.getAllByRole('link', { current: 'page' }).map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/especes', '/especes']); // onglet et rail
  });

  it.each(['/parametres/securite', '/depenses'])('%s : la rubrique Compte est active', (path) => {
    mockedAuth.mockReturnValue({ user: { email: 'a@b.c' }, isLoading: false, logout });
    (usePathname as jest.Mock).mockReturnValue(path);
    render(<AppShell>…</AppShell>);
    const hrefs = screen.getAllByRole('link', { current: 'page' }).map((link) => link.getAttribute('href'));
    expect(new Set(hrefs)).toEqual(new Set(['/parametres']));
    expect(within(railAndTabs().rail).getByRole('link', { name: 'nav.account', current: 'page' })).toHaveAttribute('href', '/parametres');
    expect(within(screen.getByRole('banner')).queryByRole('link', { name: 'nav.account' })).not.toBeInTheDocument();
    expect(within(railAndTabs().tabbar).queryByRole('link', { name: 'nav.account' })).not.toBeInTheDocument();
  });

  it('le logo ouvre « Aujourd’hui », pas la page d’accueil commerciale', () => {
    mockedAuth.mockReturnValue({ user: { email: 'a@b.c' }, isLoading: false, logout });
    render(<AppShell>…</AppShell>);
    const brands = screen.getAllByRole('link', { name: /common\.appName/ });
    expect(brands).toHaveLength(2);
    brands.forEach((brand) => expect(brand).toHaveAttribute('href', '/mes-animaux'));
  });

  it('visiteur sans session : aucun sondage, accès à la page de présentation depuis le rail et l’onglet', () => {
    mockedAuth.mockReturnValue({ user: null, isLoading: false, logout });
    render(<AppShell>…</AppShell>);
    expect(mockCommunity).toHaveBeenCalledWith(false);
    const { rail, tabbar } = railAndTabs();
    expect(hrefs(rail)).toContain('/communaute');
    expect(hrefs(tabbar)).toEqual(['/mes-animaux', '/agenda', '/especes', '/magasin', '/communaute']);
    expect(within(screen.getByRole('banner')).queryByRole('link', { name: 'nav.account' })).not.toBeInTheDocument();
  });

  it('Communauté fermée : « bientôt », désactivée, sans lien mort', () => {
    mockAvailability = 'unavailable';
    mockedAuth.mockReturnValue({ user: null, isLoading: false, logout });
    render(<AppShell>…</AppShell>);
    const rail = screen.getByRole('navigation', { name: 'home.mainNavigation' });
    const community = within(rail).getByText('nav.community').parentElement!;
    expect(community.tagName).toBe('SPAN');
    expect(community).toHaveAttribute('aria-disabled', 'true');
    expect(community).toHaveTextContent('nav.soon');
    expect(screen.queryByRole('link', { name: /nav\.community/ })).not.toBeInTheDocument();
    expect(within(railAndTabs().tabbar).getByText('nav.community').parentElement).toHaveAttribute('aria-disabled', 'true');
  });

  it('destination active marquée aria-current (onglet et rail)', () => {
    mockedAuth.mockReturnValue({ user: { email: 'a@b.c' }, isLoading: false, logout });
    render(<AppShell>…</AppShell>);
    const current = screen.getAllByRole('link', { current: 'page' });
    expect(current).toHaveLength(2);
    current.forEach((link) => expect(link).toHaveAttribute('href', '/agenda'));
  });

  it('Espèces : mène à la recherche de l\'app et reste active sur une fiche', () => {
    mockedAuth.mockReturnValue({ user: null, isLoading: false, logout });
    (usePathname as jest.Mock).mockReturnValue('/species/2435099');
    render(<AppShell>…</AppShell>);
    const current = screen.getAllByRole('link', { current: 'page' });
    expect(current).toHaveLength(2);
    current.forEach((link) => {
      expect(link).toHaveAttribute('href', '/especes');
      expect(link).toHaveTextContent('nav.species');
    });
  });

  it('connecté : profil (e-mail) et déconnexion', () => {
    mockedAuth.mockReturnValue({ user: { email: 'smoke@captivia.test' }, isLoading: false, logout });
    render(<AppShell>…</AppShell>);
    expect(screen.getByText('smoke@captivia.test')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'common.logout' }));
    expect(logout).toHaveBeenCalled();
    expect(screen.queryByText('nav.guest')).not.toBeInTheDocument();
  });

  it('mode invité : « Invité · Créer un compte » à la place du profil', () => {
    mockedAuth.mockReturnValue({ user: null, isLoading: false, logout });
    render(<AppShell>…</AppShell>);
    expect(screen.getByText('nav.guest')).toBeInTheDocument();
    const ctas = screen.getAllByRole('link', { name: 'nav.createAccount' });
    expect(ctas.length).toBeGreaterThanOrEqual(1);
    ctas.forEach((cta) => expect(cta).toHaveAttribute('href', '/register'));
    expect(screen.queryByRole('button', { name: 'common.logout' })).not.toBeInTheDocument();
  });

  it('session invité (sans e-mail) : « Invité · Créer un compte » vers la conversion, jamais de déconnexion', () => {
    mockedAuth.mockReturnValue({
      user: { id: 'g1', email: null, isGuest: true, locale: 'fr', isPremium: false },
      isLoading: false,
      logout,
    });
    render(<AppShell>…</AppShell>);
    expect(screen.getByText('nav.guest')).toBeInTheDocument();
    const ctas = screen.getAllByRole('link', { name: 'nav.createAccount' });
    expect(ctas.length).toBeGreaterThanOrEqual(2); // rail + barre haute
    ctas.forEach((cta) => expect(cta).toHaveAttribute('href', '/sauvegarder'));
    expect(screen.queryByRole('button', { name: 'common.logout' })).not.toBeInTheDocument();
  });

  it.each(['unknown', 'unavailable'] as const)('Communauté « %s » : toujours « bientôt », sans lien', (state) => {
    mockAvailability = state;
    mockedAuth.mockReturnValue({ user: { email: 'a@b.c' }, isLoading: false, logout });
    render(<AppShell>…</AppShell>);
    expect(screen.queryByRole('link', { name: /nav\.community/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('nav.soon').length).toBeGreaterThan(0);
  });

  it("Communauté ouverte (l'API répond) : vrai lien, actif sous /communaute", () => {
    mockAvailability = 'available';
    (usePathname as jest.Mock).mockReturnValue('/communaute/publication/abc');
    mockedAuth.mockReturnValue({ user: { email: 'a@b.c' }, isLoading: false, logout });
    render(<AppShell>…</AppShell>);
    const links = screen.getAllByRole('link', { name: 'nav.community' });
    expect(links).toHaveLength(2); // onglet + rail
    links.forEach((link) => {
      expect(link).toHaveAttribute('href', '/communaute');
      expect(link).toHaveAttribute('aria-current', 'page');
    });
    expect(screen.queryByText('nav.soon')).not.toBeInTheDocument();
  });
});
