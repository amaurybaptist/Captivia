import type { AnchorHTMLAttributes, ReactElement, ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import fr from '../../../../messages/fr.json';
import CommunityConversationPage from '@/app/[locale]/(app)/communaute/messages/[handle]/page';
import CommunityMessagesPage from '@/app/[locale]/(app)/communaute/messages/page';
import { ApiError, api } from '@/lib/api';
import { communityApi, type Conversation, type ConversationItem, type PrivateMessage } from '@/lib/community';
import type { CommunitySession } from '../CommunityGate';
import { resetCommunityStatusForTests } from '../communityStatus';
import { NOW, Social, me, session } from '../__fixtures__/social';

jest.unmock('next-intl');
const mockReplace = jest.fn();
const mockRouter = { push: jest.fn(), replace: mockReplace };
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => mockRouter,
  usePathname: () => '/communaute/messages',
}));
let address = '';
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(address) }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: 't', isLoading: false }) }));
jest.mock('../CommunityGate', () => {
  const actual = jest.requireActual('../CommunityGate');
  return { __esModule: true, ...actual, default: ({ children }: { children: ReactNode }) => children };
});

const item = (overrides: Partial<ConversationItem> = {}): ConversationItem => ({
  handle: 'tom',
  avatarUrl: null,
  lastMessageAt: NOW,
  lastMessage: { body: 'Et la mue ?', sentByMe: false },
  unread: 2,
  ...overrides,
});
const message = (id: string, overrides: Partial<PrivateMessage> = {}): PrivateMessage => ({ id, body: `Message ${id}`, sentByMe: false, createdAt: NOW, ...overrides });
const talk = (overrides: Partial<Conversation> = {}): Conversation => ({
  member: { handle: 'tom', avatarUrl: null },
  state: 'open',
  canWrite: true,
  asRequest: false,
  items: [message('m2', { createdAt: '2026-10-03T10:01:00.000Z' }), message('m1', { sentByMe: true })],
  nextCursor: null,
  ...overrides,
});

const show = (node: ReactElement, value: CommunitySession = session) =>
  render(
    <Social messages={fr} value={value}>
      {node}
    </Social>,
  );
const openTalk = async (value: CommunitySession = session) => {
  await act(async () => {
    show(<CommunityConversationPage params={Promise.resolve({ locale: 'fr', handle: 'tom' })} />, value);
  });
};
const field = () => screen.getByLabelText('Votre message à @tom');

let read: jest.SpyInstance;
beforeEach(() => {
  address = '';
  mockReplace.mockClear();
  resetCommunityStatusForTests();
  jest.spyOn(api, 'getProfile').mockResolvedValue({ role: 'USER' } as never);
  jest.spyOn(communityApi, 'unreadActivity').mockResolvedValue({ count: 0 });
  jest.spyOn(communityApi, 'unreadMessages').mockResolvedValue({ unread: 1, requests: 1 });
  read = jest.spyOn(communityApi, 'readConversation').mockResolvedValue(undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('liste des messages', () => {
  it('conversations, puis demandes ; l’adresse suit et la navigation annonce ce qui attend', async () => {
    const list = jest.spyOn(communityApi, 'conversations').mockImplementation(async (_t, box) => ({ items: box === 'inbox' ? [item()] : [], nextCursor: null }));
    show(<CommunityMessagesPage />);
    const row = await screen.findByRole('link', { name: /@tom/ });
    expect(row).toHaveAttribute('href', '/communaute/messages/tom');
    expect(row).toHaveTextContent('Et la mue ?');
    expect(row).toHaveTextContent('2 messages non lus');
    expect(await screen.findByText('2 messages ou demandes à lire')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Demandes 1 demande à voir' }));
    expect(await screen.findByRole('heading', { name: 'Aucune demande' })).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith('t', 'requests', null);
    expect(window.location.search).toBe('?boite=demandes');
  });

  it('sans profil : l’invitation à le créer, aucune requête', () => {
    const list = jest.spyOn(communityApi, 'conversations');
    show(<CommunityMessagesPage />, { ...session, me: { ...me, profile: null, canPublish: false, reasons: ['COMMUNITY_PROFILE_REQUIRED'] } });
    expect(screen.getByRole('link', { name: 'Créer mon profil' })).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });

  it('app mobile : `?handle=` ouvre la conversation', async () => {
    address = 'handle=tom';
    jest.spyOn(communityApi, 'conversation').mockResolvedValue(talk());
    show(<CommunityMessagesPage />);
    expect(await screen.findByRole('log', { name: 'Conversation avec @tom' })).toBeInTheDocument();
  });
});

describe('conversation', () => {
  it('dans l’ordre, en texte brut, lue jusqu’au dernier message reçu', async () => {
    jest.spyOn(communityApi, 'conversation').mockResolvedValue(
      talk({ items: [message('m2', { body: '<b>gras</b> https://exemple.org', createdAt: '2026-10-03T10:01:00.000Z' }), message('m1', { sentByMe: true })] }),
    );
    await openTalk();
    const log = await screen.findByRole('log');
    expect(log.textContent!.indexOf('Message m1')).toBeLessThan(log.textContent!.indexOf('<b>gras</b>'));
    expect(within(log).queryByRole('link')).not.toBeInTheDocument();
    expect(log.querySelector('b')).toBeNull();
    await waitFor(() => expect(read).toHaveBeenCalledWith('t', 'tom', 'm2'));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('envoi coupé : le texte reste, et le nouvel essai porte le même jeton', async () => {
    jest.spyOn(communityApi, 'conversation').mockResolvedValue(talk());
    const send = jest
      .spyOn(communityApi, 'sendMessage')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(message('m3', { body: 'Bonjour', sentByMe: true, createdAt: '2026-10-03T10:02:00.000Z' }))
      .mockResolvedValueOnce(message('m4', { body: 'Bonjour', sentByMe: true, createdAt: '2026-10-03T10:03:00.000Z' }));
    await openTalk();
    await screen.findByRole('log');
    fireEvent.change(field(), { target: { value: 'Bonjour' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(field()).toHaveValue('Bonjour');
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    await waitFor(() => expect(field()).toHaveValue(''));
    expect(within(screen.getByRole('log')).getByText('Bonjour')).toBeInTheDocument();
    const keys = () => send.mock.calls.map(([, , body]) => body.clientKey);
    expect(keys()[1]).toBe(keys()[0]);
    // Le même mot écrit une seconde fois est un autre message.
    fireEvent.change(field(), { target: { value: 'Bonjour' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(3));
    expect(keys()[2]).not.toBe(keys()[0]);
  });

  it('premier message en demande : dit avant l’envoi, puis l’attente remplace le champ', async () => {
    const load = jest
      .spyOn(communityApi, 'conversation')
      .mockResolvedValueOnce(talk({ state: 'none', asRequest: true, items: [] }))
      .mockResolvedValue(talk({ state: 'sent', canWrite: false, items: [message('m1', { sentByMe: true })] }));
    jest.spyOn(communityApi, 'sendMessage').mockResolvedValue(message('m1', { sentByMe: true }));
    await openTalk();
    expect(await screen.findByText(/votre premier message part en demande/)).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: 'Bonjour' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText('Demande envoyée')).toBeInTheDocument();
    expect(screen.queryByLabelText('Votre message à @tom')).not.toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('demande reçue : accepter ouvre le champ, refuser la supprime sans prévenir', async () => {
    jest.spyOn(communityApi, 'conversation').mockResolvedValue(talk({ state: 'received', items: [message('m1')] }));
    const accept = jest.spyOn(communityApi, 'acceptConversation').mockResolvedValue(undefined);
    await openTalk();
    expect(await screen.findByText('@tom aimerait échanger avec vous')).toBeInTheDocument();
    expect(screen.queryByLabelText('Votre message à @tom')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Accepter' }));
    await waitFor(() => expect(field()).toBeInTheDocument());
    expect(accept).toHaveBeenCalledWith('t', 'tom');
  });

  it('refuser demande confirmation, puis revient à la liste', async () => {
    jest.spyOn(communityApi, 'conversation').mockResolvedValue(talk({ state: 'received', items: [message('m1')] }));
    const remove = jest.spyOn(communityApi, 'deleteConversation').mockResolvedValue(undefined);
    await openTalk();
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser' }));
    const dialog = await screen.findByRole('alertdialog', { name: /Refuser cette demande/ });
    expect(dialog).toHaveTextContent("@tom n'en est pas averti");
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refuser' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/communaute/messages'));
    expect(remove).toHaveBeenCalledWith('t', 'tom');
  });

  it('suspendu : on lit, on n’écrit pas, et la raison est dite', async () => {
    jest.spyOn(communityApi, 'conversation').mockResolvedValue(talk());
    await openTalk({ ...session, me: { ...me, canPublish: false, reasons: ['COMMUNITY_SUSPENDED'], suspendedUntil: '2026-12-01T00:00:00.000Z' } });
    expect(await screen.findByRole('log')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Envoyer' })).not.toBeInTheDocument();
    expect(screen.getByText(/1 déc\. 2026/)).toBeInTheDocument();
  });

  it('introuvable ou bloqué : la même page, sans dire lequel', async () => {
    jest.spyOn(communityApi, 'conversation').mockRejectedValue(new ApiError(404, 'nope', 'COMMUNITY_NOT_FOUND'));
    await openTalk();
    expect(await screen.findByRole('heading', { name: 'Conversation indisponible' })).toBeInTheDocument();
  });

  it('signaler un message reçu : ce que l’équipe verra est dit avant', async () => {
    jest.spyOn(communityApi, 'conversation').mockResolvedValue(talk());
    const report = jest.spyOn(communityApi, 'reportMessage').mockResolvedValue({ reported: true, alreadyReported: false });
    await openTalk();
    const buttons = await screen.findAllByRole('button', { name: 'Signaler ce message' });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Signaler ce message' });
    expect(dialog).toHaveTextContent('les trois qui le précèdent au plus');
    fireEvent.click(within(dialog).getAllByRole('radio')[0]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Envoyer le signalement' }));
    await waitFor(() => expect(report).toHaveBeenCalledWith('t', 'm2', expect.objectContaining({ reason: expect.any(String) })));
  });

  it('se relit toutes les quinze secondes, seulement quand l’écran est visible', async () => {
    jest.useFakeTimers();
    const load = jest.spyOn(communityApi, 'conversation').mockResolvedValue(talk());
    await openTalk();
    expect(load).toHaveBeenCalledTimes(1);
    load.mockResolvedValue(talk({ items: [message('m3', { body: 'Tout juste arrivé', createdAt: '2026-10-03T10:05:00.000Z' }), ...talk().items] }));
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Tout juste arrivé')).toBeInTheDocument();
    const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(load).toHaveBeenCalledTimes(2);
    visibility.mockRestore();
  });

  it('messages précédents : ajoutés au-dessus, sans doublon', async () => {
    const load = jest.spyOn(communityApi, 'conversation').mockResolvedValueOnce(talk({ nextCursor: 'c1' })).mockResolvedValueOnce(
      talk({ items: [message('m1', { sentByMe: true }), message('m0', { body: 'Le tout premier', createdAt: '2026-10-01T10:00:00.000Z' })] }),
    );
    await openTalk();
    fireEvent.click(await screen.findByRole('button', { name: 'Voir les messages précédents' }));
    expect(await screen.findByText('Le tout premier')).toBeInTheDocument();
    expect(load).toHaveBeenLastCalledWith('t', 'tom', 'c1');
    expect(screen.getAllByText('Message m1')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Voir les messages précédents' })).not.toBeInTheDocument();
  });
});
