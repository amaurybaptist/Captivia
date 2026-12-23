import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { fireEvent, render as renderNode, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '../../../messages/fr.json';
import LoginPage from '../[locale]/(auth)/login/page';
import RegisterPage from '../[locale]/(auth)/register/page';
import { api } from '@/lib/api';

// Vrais textes : l'inscription compose ses liens légaux avec `t.rich`.
jest.unmock('next-intl');
const push = jest.fn();
const login = jest.fn();
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => ({ push, replace: jest.fn() }),
  usePathname: () => '/login',
}));
jest.mock('../../../i18n/routing', () => ({ routing: { locales: ['fr', 'en', 'es', 'de', 'it', 'pt'], defaultLocale: 'fr' } }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: null, isLoading: false, login }) }));

const render = (page: ReactNode) =>
  renderNode(
    <NextIntlClientProvider locale="fr" messages={fr as never} timeZone="Europe/Paris">
      {page}
    </NextIntlClientProvider>,
  );
const at = (path: string) => window.history.replaceState(null, '', path);
const signIn = (container: HTMLElement) => {
  fireEvent.change(container.querySelector('input[type="email"]')!, { target: { value: 'lea@example.test' } });
  fireEvent.change(container.querySelector('input[type="password"]')!, { target: { value: 'motdepasse-solide-42' } });
  fireEvent.submit(container.querySelector('form')!);
};

beforeEach(() => {
  push.mockReset();
  jest.spyOn(api, 'login').mockResolvedValue({ accessToken: 't', refreshToken: 'r', user: { id: 'u1' } } as never);
});
afterEach(() => {
  jest.restoreAllMocks();
  at('/');
});

describe('connexion : retour à la page demandée', () => {
  it('rouvre la publication du lien', async () => {
    at('/login?next=%2Fcommunaute%2Fpublication%2Fp1');
    signIn(render(<LoginPage />).container);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/communaute/publication/p1'));
  });

  it('sans destination, ou avec une adresse étrangère : mes animaux', async () => {
    at('/login?next=https%3A%2F%2Fevil.example%2Fcommunaute');
    signIn(render(<LoginPage />).container);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/mes-animaux'));
  });

  it('passer de la connexion à l’inscription, et retour, garde la destination', () => {
    at('/login?next=%2Fcommunaute%2Factivite');
    const { unmount } = render(<LoginPage />);
    expect(screen.getByRole('link', { name: 'Créer un compte' })).toHaveAttribute('href', '/register?next=%2Fcommunaute%2Factivite');
    unmount();
    render(<RegisterPage />);
    expect(screen.getByRole('link', { name: 'Se connecter' })).toHaveAttribute('href', '/login?next=%2Fcommunaute%2Factivite');
  });
});
