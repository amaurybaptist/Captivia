import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '../../../../messages/fr.json';
import { ApiError, BACKEND_UNAVAILABLE_MESSAGE } from '@/lib/api';
import { communityApi, markCommunityAvailable, resetCommunityAvailabilityForTests } from '@/lib/community';
import CommunityGate, { useCommunity } from '../CommunityGate';
import { rememberMe, resetCommunityMemoryForTests } from '../communityMemory';
import { me } from '../__fixtures__/social';

jest.unmock('next-intl');
let auth: { user: { id: string } | null; token: string | null; isLoading: boolean };
let path = '/communaute';
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  usePathname: () => path,
}));

function Who() {
  return <p>Bonjour {useCommunity().me.profile?.handle}</p>;
}
const show = () =>
  render(
    <NextIntlClientProvider locale="fr" messages={fr as never} timeZone="Europe/Paris">
      <CommunityGate>
        <Who />
      </CommunityGate>
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  path = '/communaute';
  auth = { user: { id: 'u1' }, token: 't', isLoading: false };
  resetCommunityMemoryForTests();
  resetCommunityAvailabilityForTests();
  markCommunityAvailable();
});
afterEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
});

it('compte déjà lu : la page s’affiche au premier rendu, et une coupure réseau ne la retire pas', async () => {
  const load = jest.spyOn(communityApi, 'me').mockResolvedValueOnce(me);
  const first = show();
  expect(screen.queryByText('Bonjour lea')).not.toBeInTheDocument();
  expect(await screen.findByText('Bonjour lea')).toBeInTheDocument();
  first.unmount();

  load.mockRejectedValueOnce(new Error(BACKEND_UNAVAILABLE_MESSAGE));
  show();
  expect(screen.getByText('Bonjour lea')).toBeInTheDocument();
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(screen.getByText('Bonjour lea')).toBeInTheDocument();
});

it('autre session : jamais le compte de la précédente ; session expirée : la page cède la place', async () => {
  rememberMe('ancien', me);
  jest.spyOn(communityApi, 'me').mockRejectedValue(new ApiError(401, 'expired'));
  show();
  expect(screen.queryByText('Bonjour lea')).not.toBeInTheDocument();
  expect(await screen.findByText('Votre session a expiré')).toBeInTheDocument();
});

it('visiteur : un lien reçu dit pourquoi il faut un compte, le volet se présente ailleurs', async () => {
  auth = { user: null, token: null, isLoading: false };
  const { unmount } = show();
  expect(await screen.findByRole('heading', { name: 'Des passionnés vous attendent' })).toBeInTheDocument();
  unmount();
  path = '/communaute/publication/3f2a';
  show();
  expect(await screen.findByRole('heading', { name: 'Un compte pour ouvrir cette page' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: "J'ai déjà un compte" })).toBeInTheDocument();
});
