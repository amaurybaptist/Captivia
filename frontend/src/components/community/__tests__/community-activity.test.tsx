import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import de from '../../../../messages/de.json';
import en from '../../../../messages/en.json';
import es from '../../../../messages/es.json';
import fr from '../../../../messages/fr.json';
import it_ from '../../../../messages/it.json';
import pt from '../../../../messages/pt.json';
import CommunityActivityPage from '@/app/[locale]/(app)/communaute/activite/page';
import { ApiError, api } from '@/lib/api';
import { communityApi, type ActivityItem } from '@/lib/community';
import type { CommunitySession } from '../CommunityGate';
import { resetCommunityStatusForTests } from '../communityStatus';
import { Social, activity, session } from '../__fixtures__/social';

// Les vrais textes : une phrase d'activité n'a de sens que composée.
jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
      {...props}
    >
      {children}
    </a>
  ),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/communaute/activite',
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: 't', isLoading: false }) }));
// La porte d'entrée du volet a ses propres tests : ici, la page d'un membre déjà entré.
jest.mock('../CommunityGate', () => {
  const actual = jest.requireActual('../CommunityGate');
  return { __esModule: true, ...actual, default: ({ children }: { children: ReactNode }) => children };
});

const page = (items: ActivityItem[], nextCursor: string | null = null) => ({ items, nextCursor });
const show = (messages: Record<string, unknown> = fr, locale = 'fr', value: CommunitySession = session) =>
  render(
    <Social messages={messages} locale={locale} value={value}>
      <CommunityActivityPage />
    </Social>,
  );

beforeEach(() => {
  resetCommunityStatusForTests();
  jest.spyOn(api, 'getProfile').mockResolvedValue({ role: 'USER' } as never);
  jest.spyOn(communityApi, 'unreadActivity').mockResolvedValue({ count: 2 });
  jest.spyOn(communityApi, 'unreadMessages').mockResolvedValue({ unread: 0, requests: 0 });
});
afterEach(() => jest.restoreAllMocks());

const rows = async () => within(await screen.findByRole('list', { name: 'Activité récente' })).getAllByRole('link');

it('chaque ligne dit qui, combien et sur quoi, et mène au bon endroit', async () => {
  jest.spyOn(communityApi, 'activity').mockResolvedValue(
    page([
      activity({ id: 'a1' }),
      activity({ id: 'a2', count: 3, post: { id: 'post-2', type: 'QUESTION', excerpt: 'Ma gecko refuse', imageUrl: null } }),
      activity({ id: 'a3', kind: 'like', count: 3, commentId: null, excerpt: null, read: true }),
      activity({ id: 'a4', kind: 'like', count: 2, actor: null, commentId: null, excerpt: null, read: true }),
      activity({ id: 'a5', kind: 'reply', read: true }),
      activity({ id: 'a6', kind: 'helpful', read: true }),
      activity({ id: 'a7', kind: 'moderation', actor: null, post: null, commentId: null, excerpt: null, read: true, decision: { id: 'd1', action: 'HIDE', targetType: 'USER', appealStatus: 'NONE' } }),
      activity({ id: 'a8', kind: 'moderation', actor: null, post: null, commentId: null, excerpt: null, read: true, decision: { id: 'd2', action: 'DELETE', targetType: 'POST', appealStatus: 'REVERSED' } }),
      activity({ id: 'a9', kind: 'mention', read: true }),
      activity({ id: 'a10', kind: 'follow', post: null, commentId: null, excerpt: null, read: true }),
      activity({ id: 'a11', kind: 'follow', count: 3, post: null, commentId: null, excerpt: null, read: true }),
    ]),
  );
  show();
  const links = await rows();
  const read = links.map((link) => [link.textContent, link.getAttribute('href')]);
  expect(read[0]).toEqual([expect.stringContaining('Non lu\u00a0: @tom a répondu à votre publication'), '/communaute/publication/post-1#reponse-com-1']);
  expect(read[1]).toEqual([expect.stringContaining('3 nouvelles réponses à votre question (dernière\u00a0: @tom)'), '/communaute/publication/post-2#reponse-com-1']);
  expect(read[2]).toEqual([expect.stringMatching(/^@tom et 2 autres personnes aiment votre publication/), '/communaute/publication/post-1']);
  expect(read[3][0]).toContain('Un ancien membre et une autre personne aiment votre publication');
  expect(read[4][0]).toContain('@tom vous a répondu');
  expect(read[5][0]).toContain('@tom a marqué votre réponse comme utile');
  expect(read[6]).toEqual([expect.stringMatching(/Pseudo remplacé.*Lire le motif et les recours possibles/), '/communaute/decisions/d1']);
  expect(read[7]).toEqual([expect.stringMatching(/Votre recours a été accepté\u00a0: décision annulée.*Lire la réponse de l'équipe/), '/communaute/decisions/d2']);
  expect(read[8]).toEqual([expect.stringContaining('@tom vous a mentionné'), '/communaute/publication/post-1#reponse-com-1']);
  expect(read[9]).toEqual([expect.stringContaining('@tom vous suit'), '/communaute/u/tom']);
  expect(read[10]).toEqual([expect.stringContaining('@tom et 2 autres personnes vous suivent'), '/communaute/abonnements?vue=abonnes']);
});

it('ouvrir une ligne la marque lue ; « tout marquer » vide la pastille', async () => {
  jest.spyOn(communityApi, 'activity').mockResolvedValue(page([activity({ id: 'a1' }), activity({ id: 'a2' }), activity({ id: 'a3', read: true })]));
  const mark = jest.spyOn(communityApi, 'markActivityRead').mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
  show();
  const links = await rows();
  expect(await screen.findByText('2 nouveautés à lire', { selector: '[role=status]' })).toBeInTheDocument();

  fireEvent.click(links[0]);
  await waitFor(() => expect(mark).toHaveBeenCalledWith('t', { ids: ['a1'] }));
  expect(await screen.findByText('1 nouveauté à lire', { selector: '[role=status]' })).toBeInTheDocument();
  expect(within((await rows())[0]).queryByText('Non lu :')).not.toBeInTheDocument();
  // Déjà lue : aucune requête.
  fireEvent.click(links[2]);
  expect(mark).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Tout marquer comme lu' }));
  expect(await screen.findByText('Tout est lu.')).toBeInTheDocument();
  expect(mark).toHaveBeenLastCalledWith('t', {});
  expect(screen.getByRole('link', { name: 'Activité' })).toBeInTheDocument();
  expect(screen.queryByText('Non lu :')).not.toBeInTheDocument();
});

it('échec de « tout marquer » : rien ne change et la page le dit', async () => {
  jest.spyOn(communityApi, 'activity').mockResolvedValue(page([activity()]));
  jest.spyOn(communityApi, 'markActivityRead').mockRejectedValue(new ApiError(500, 'boom'));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Tout marquer comme lu' }));
  expect(await screen.findByRole('alert')).toHaveTextContent("Rien n'a pu être marqué comme lu");
  expect(screen.getByText('Non lu :')).toBeInTheDocument();
});

it('rien encore : un état vide qui invite au fil ; un invité est invité à créer un compte', async () => {
  const fetchActivity = jest.spyOn(communityApi, 'activity').mockResolvedValue(page([]));
  const { unmount } = show();
  expect(await screen.findByRole('heading', { name: "C'est calme par ici" })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Voir le fil' })).toHaveAttribute('href', '/communaute');
  unmount();
  fetchActivity.mockClear();
  show(fr, 'fr', { ...session, isGuest: true });
  expect(screen.getByRole('link', { name: /Créer/ })).toHaveAttribute('href', '/sauvegarder?next=%2Fcommunaute%2Factivite');
  expect(fetchActivity).not.toHaveBeenCalled();
});

it.each([
  ['fr', fr],
  ['en', en],
  ['es', es],
  ['de', de],
  ['it', it_],
  ['pt', pt],
])('%s : toutes les phrases se composent, au singulier comme au pluriel', async (locale, messages) => {
  const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const items = (['comment', 'reply', 'like', 'helpful'] as const).flatMap((kind) =>
    [1, 2, 5].flatMap((count) =>
      (['PHOTO', 'QUESTION'] as const).map((type) => activity({ id: `${kind}-${count}-${type}`, kind, count, post: { id: 'p', type, excerpt: 'x', imageUrl: null } })),
    ),
  );
  jest.spyOn(communityApi, 'activity').mockResolvedValue(page(items));
  show(messages, locale);
  const list = await screen.findByRole('list', { name: (messages as typeof fr).community.activity.listLabel });
  const links = within(list).getAllByRole('link');
  expect(links).toHaveLength(items.length);
  for (const link of links) {
    expect(link.textContent).toContain('@tom');
    expect(link.textContent).not.toMatch(/[{}#]|community\./);
  }
  expect(errors.mock.calls.filter(([message]) => /Intl|MISSING|FORMATTING/.test(String(message)))).toEqual([]);
});
