import { render, screen } from '@testing-library/react';

jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'a@example.test', isPremium: false }, token: 'jeton', isLoading: false, logout: jest.fn() }) }));
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/parametres',
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
jest.mock('@/components/guest/GuestSaveBanner', () => ({ GuestSaveBanner: () => null }));

import SettingsPage from '../[locale]/(app)/parametres/page';

/** Les dépenses n'ont pas d'onglet : la page Compte est leur accès permanent, offre gratuite comprise. */
it('page Compte : une ligne mène aux dépenses, sans abonnement', () => {
  render(<SettingsPage />);
  expect(screen.getByRole('link', { name: /settings\.expensesTitle/ })).toHaveAttribute('href', '/depenses');
});
