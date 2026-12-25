import { useState, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

it('jeton renouvelé pendant la visite : la page ouverte garde sa saisie', async () => {
  jest.spyOn(communityApi, 'me').mockResolvedValueOnce(me).mockReturnValue(new Promise(() => undefined));
  function Writing() {
    const [text, setText] = useState('');
    return <input aria-label={`Réponse ${useCommunity().token}`} value={text} onChange={(e) => setText(e.target.value)} />;
  }
  const view = () => (
    <NextIntlClientProvider locale="fr" messages={fr as never} timeZone="Europe/Paris">
      <CommunityGate>
        <Writing />
      </CommunityGate>
    </NextIntlClientProvider>
  );
  const { rerender } = render(view());
  fireEvent.change(await screen.findByLabelText('Réponse t'), { target: { value: 'Il mue depuis trois jours' } });
  auth = { ...auth, token: 't2' };
  rerender(view());
  expect(screen.getByLabelText('Réponse t2')).toHaveValue('Il mue depuis trois jours');
});

it('visiteur, API muette : rien ne l’invite dans un volet peut-être fermé', async () => {
  auth = { user: null, token: null, isLoading: false };
  localStorage.clear();
  resetCommunityAvailabilityForTests();
  show();
  expect(await screen.findByRole('heading', { name: 'La communauté ouvre bientôt' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Des passionnés vous attendent' })).not.toBeInTheDocument();
});

it('visiteur : un lien reçu dit pourquoi il faut un compte, le volet se présente ailleurs', async () => {
  auth = { user: null, token: null, isLoading: false };
  const { unmount } = show();
  expect(await screen.findByRole('heading', { name: 'Des passionnés vous attendent' })).toBeInTheDocument();
  unmount();
  path = '/communaute/publication/3f2a';
  show();
  expect(await screen.findByRole('heading', { name: 'Un compte pour ouvrir cette page' })).toBeInTheDocument();
  // Souvent un membre, venu d'un e-mail : la connexion d'abord.
  const [first, second] = screen.getAllByRole('link');
  expect(first).toHaveAccessibleName("J'ai déjà un compte");
  expect(second).toHaveAccessibleName('Créer un compte gratuit');
});
