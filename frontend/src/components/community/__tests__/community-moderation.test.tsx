import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import fr from '../../../../messages/fr.json';
import CommunityModerationPage from '@/app/[locale]/(app)/communaute/moderation/page';
import { ApiError, api } from '@/lib/api';
import { moderationApi, communityApi, type AppealItem, type LogItem, type QueueItem, type ReportedMember, type ReportedMessage } from '@/lib/community';
import { resetCommunityStatusForTests } from '../communityStatus';
import { NOW, Social } from '../__fixtures__/social';

// Les vrais textes : un opérateur décide d'après ce qu'il lit.
jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/communaute/moderation',
}));
let address = '';
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(address) }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: 't', isLoading: false }) }));
jest.mock('../CommunityGate', () => {
  const actual = jest.requireActual('../CommunityGate');
  return { __esModule: true, ...actual, default: ({ children }: { children: ReactNode }) => children };
});

const queued = (id: string, overrides: Partial<QueueItem> = {}): QueueItem => ({
  targetType: 'POST',
  targetId: id,
  postId: id,
  postType: 'PHOTO',
  body: `Texte ${id}`,
  status: 'VISIBLE',
  hiddenAt: null,
  reviewedAt: null,
  createdAt: NOW,
  media: [],
  authorHandle: 'tom',
  isMine: false,
  openReports: 1,
  firstReportedAt: NOW,
  reasons: { SPAM: 1 },
  details: [],
  ...overrides,
});
const member = (overrides: Partial<ReportedMember> = {}): ReportedMember => ({
  handle: 'tom',
  avatarUrl: 'http://localhost:3001/community/media/a.webp',
  memberSince: NOW,
  suspendedUntil: null,
  isMe: false,
  openReports: 2,
  firstReportedAt: NOW,
  reasons: { IMPERSONATION: 2 },
  details: [],
  decisions: [],
  ...overrides,
});
const reported = (overrides: Partial<ReportedMessage> = {}): ReportedMessage => ({
  id: 'r1',
  reason: 'HARASSMENT',
  details: 'Il insiste malgré mon refus.',
  reportedAt: NOW,
  senderHandle: 'tom',
  suspendedUntil: null,
  isMe: false,
  decisions: [],
  body: 'Donnez-moi votre adresse.',
  sentAt: NOW,
  context: [{ fromReporter: true, body: 'Non merci.', at: NOW }],
  ...overrides,
});
const decision = {
  id: 'd1',
  action: 'HIDE' as const,
  targetType: 'POST' as const,
  targetId: 'p1',
  reason: 'SPAM' as const,
  statement: 'Publicité répétée.',
  automated: false,
  suspendedUntil: null,
  createdAt: NOW,
  appealStatus: 'PENDING' as const,
  appealDeadline: null,
  canAppeal: false,
  appealStatement: null,
  appealResolvedAt: null,
};
const appeal = (overrides: Partial<AppealItem> = {}): AppealItem => ({ ...decision, subjectHandle: 'tom', appealText: 'Je plaisantais.', appealedAt: NOW, content: null, blockedBy: null, ...overrides }) as AppealItem;
const logged = (overrides: Partial<LogItem> = {}): LogItem => ({ ...decision, appealStatus: 'NONE', subjectHandle: 'tom', operatorHandle: 'nina', notifiedAt: NOW, canLift: false, ...overrides }) as LogItem;

const page = <T,>(items: T[], nextOffset: number | null = null) => ({ items, nextOffset });

beforeEach(() => {
  address = '';
  resetCommunityStatusForTests();
  jest.spyOn(api, 'getProfile').mockResolvedValue({ role: 'OPERATOR' } as never);
  jest.spyOn(communityApi, 'unreadActivity').mockResolvedValue({ count: 0 });
  jest.spyOn(communityApi, 'unreadMessages').mockResolvedValue({ unread: 0, requests: 0 });
  jest.spyOn(moderationApi, 'counts').mockResolvedValue({ reports: 1, members: 2, appeals: 0, hidden: 0 });
  jest.spyOn(moderationApi, 'queue').mockResolvedValue(page([queued('p1')]));
  jest.spyOn(moderationApi, 'members').mockResolvedValue(page([member()]));
  jest.spyOn(moderationApi, 'appeals').mockResolvedValue(page([appeal()]));
  jest.spyOn(moderationApi, 'log').mockResolvedValue({ items: [logged()], nextCursor: null });
});
afterEach(() => {
  jest.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

const show = () =>
  render(
    <Social messages={fr}>
      <CommunityModerationPage />
    </Social>,
  );
/** Radix change d'onglet à l'appui, pas au clic. */
const openTab = async (name: RegExp) => fireEvent.mouseDown(await screen.findByRole('tab', { name }), { button: 0 });

it('un membre ordinaire ne voit que le refus', async () => {
  (moderationApi.counts as jest.Mock).mockRejectedValue(new ApiError(403, 'forbidden'));
  show();
  expect(await screen.findByText("Réservé à l'équipe de modération")).toBeInTheDocument();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  expect(moderationApi.queue).not.toHaveBeenCalled();
});

it('les files annoncent ce qui attend, et la suite se charge par décalage', async () => {
  (moderationApi.queue as jest.Mock).mockResolvedValueOnce(page([queued('p1')], 1)).mockResolvedValueOnce(page([queued('p2')]));
  show();
  expect(await screen.findByRole('tab', { name: 'Contenus 1 dossier à examiner' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tab', { name: 'Membres 2 dossiers à examiner' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Recours' })).toBeInTheDocument();
  expect(await screen.findByText('Texte p1')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Voir plus' }));
  expect(await screen.findByText('Texte p2')).toBeInTheDocument();
  expect(screen.getByText('Texte p1')).toBeInTheDocument();
  expect(moderationApi.queue).toHaveBeenLastCalledWith('t', 1);
});

it('contenu masqué automatiquement : le rétablir ou le garder masqué avec un motif, jamais « sans suite »', async () => {
  const hide = jest.spyOn(moderationApi, 'hide').mockResolvedValue(undefined as never);
  (moderationApi.queue as jest.Mock).mockResolvedValue(page([queued('p1', { status: 'HIDDEN_AUTO' })]));
  show();
  expect(await screen.findByRole('button', { name: 'Rétablir' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Classer sans suite' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Garder masqué' }));
  const dialog = await screen.findByRole('dialog', { name: 'Garder ce contenu masqué' });
  fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'SPAM' } });
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Publicité répétée.' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Garder masqué' }));
  await waitFor(() => expect(hide).toHaveBeenCalledWith('t', 'posts', 'p1', { reason: 'SPAM', statement: 'Publicité répétée.' }));
});

it('l’adresse porte l’onglet : le lien de l’e-mail ouvre les recours, changer d’onglet la met à jour', async () => {
  address = 'onglet=recours';
  show();
  expect(await screen.findByRole('tab', { name: /Recours/ })).toHaveAttribute('aria-selected', 'true');
  expect(moderationApi.queue).not.toHaveBeenCalled();
  await openTab(/Membres/);
  expect(window.location.search).toBe('?onglet=membres');
  await openTab(/Contenus/);
  expect(window.location.search).toBe('');
});

it('jamais de décision sur son propre contenu ni sur son propre profil', async () => {
  (moderationApi.queue as jest.Mock).mockResolvedValue(page([queued('p1', { isMine: true })]));
  (moderationApi.members as jest.Mock).mockResolvedValue(page([member({ isMe: true })]));
  show();
  expect(await screen.findByText(/C'est votre contenu/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Masquer' })).not.toBeInTheDocument();
  await openTab(/Membres/);
  expect(await screen.findByText(/C'est votre profil/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Remplacer le pseudo' })).not.toBeInTheDocument();
});

it('membre signalé : photo et pseudo retirables, motif et explication exigés', async () => {
  const reset = jest.spyOn(moderationApi, 'resetHandle').mockResolvedValue(undefined as never);
  show();
  await openTab(/Membres/);
  expect(await screen.findByRole('button', { name: 'Retirer la photo de profil' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Remplacer le pseudo' }));
  const dialog = await screen.findByRole('dialog', { name: 'Remplacer le pseudo @tom' });
  const confirm = within(dialog).getByRole('button', { name: 'Remplacer le pseudo' });
  fireEvent.click(confirm);
  expect(within(dialog).getByText('Choisissez le motif de la décision.')).toBeInTheDocument();
  expect(within(dialog).getByText('Écrivez au moins 10 caractères.')).toBeInTheDocument();
  expect(reset).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'IMPERSONATION' } });
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Ce pseudo est celui d’un autre élevage.' } });
  fireEvent.click(confirm);
  await waitFor(() => expect(reset).toHaveBeenCalledWith('t', 'tom', { reason: 'IMPERSONATION', statement: 'Ce pseudo est celui d’un autre élevage.' }));
  expect(await screen.findByText('Pseudo remplacé, membre prévenu')).toBeInTheDocument();
  // La file est relue après chaque décision.
  await waitFor(() => expect(moderationApi.members).toHaveBeenCalledTimes(2));
});

it('membre sans photo : rien à retirer ; classer sans suite reste une note interne', async () => {
  (moderationApi.members as jest.Mock).mockResolvedValue(page([member({ avatarUrl: null })]));
  show();
  await openTab(/Membres/);
  fireEvent.click(await screen.findByRole('button', { name: 'Classer sans suite' }));
  expect(screen.queryByRole('button', { name: 'Retirer la photo de profil' })).not.toBeInTheDocument();
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('Gardée au journal, jamais envoyée au membre.')).toBeInTheDocument();
  expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument();
});

it('message signalé : lui, ce qui le précède, et rien d’autre ; le supprimer exige un motif', async () => {
  address = 'onglet=messages';
  (moderationApi.counts as jest.Mock).mockResolvedValue({ reports: 0, members: 0, messages: 1, appeals: 0, hidden: 0 });
  jest.spyOn(moderationApi, 'messages').mockResolvedValue(page([reported()]));
  const remove = jest.spyOn(moderationApi, 'removeMessage').mockResolvedValue(undefined as never);
  show();
  expect(await screen.findByText('Donnez-moi votre adresse.')).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: /Messages.*1/ })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText('Non merci.')).toBeInTheDocument();
  expect(screen.getByText('Il insiste malgré mon refus.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Supprimer le message' }));
  const dialog = await screen.findByRole('dialog', { name: 'Supprimer ce message' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer le message' }));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'HARASSMENT' } });
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Demandes répétées après un refus.' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer le message' }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith('t', 'r1', { reason: 'HARASSMENT', statement: 'Demandes répétées après un refus.' }));
  expect(await screen.findByText('Message supprimé, auteur prévenu')).toBeInTheDocument();
});

it('message signalé : classer sans suite ; jamais de décision sur le sien', async () => {
  address = 'onglet=messages';
  jest.spyOn(moderationApi, 'messages').mockResolvedValue(page([reported(), reported({ id: 'r2', isMe: true, senderHandle: 'nina' })]));
  const dismiss = jest.spyOn(moderationApi, 'dismissMessage').mockResolvedValue(undefined as never);
  show();
  expect(await screen.findByText(/C'est votre message/)).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Supprimer le message' })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Classer sans suite' }));
  const dialog = await screen.findByRole('dialog', { name: 'Classer ce signalement sans suite' });
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Échange tendu, sans menace.' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Classer sans suite' }));
  await waitFor(() => expect(dismiss).toHaveBeenCalledWith('t', 'r1', { statement: 'Échange tendu, sans menace.' }));
});

it('message signalé : son auteur se suspend par le signalement, même parti', async () => {
  address = 'onglet=messages';
  jest.spyOn(moderationApi, 'messages').mockResolvedValue(page([reported({ senderHandle: null })]));
  const byHandle = jest.spyOn(moderationApi, 'suspend');
  const suspend = jest.spyOn(moderationApi, 'suspendSender').mockResolvedValue(undefined as never);
  show();
  expect(await screen.findByText('Ancien membre')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Supprimer le message' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Suspendre ce membre' }));
  const dialog = await screen.findByRole('dialog', { name: 'Suspendre cet ancien membre' });
  expect(dialog).toHaveTextContent('Cette personne a quitté la communauté.');
  fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'HARASSMENT' } });
  fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '30' } });
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Demandes répétées après un refus.' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Suspendre' }));
  await waitFor(() => expect(suspend).toHaveBeenCalledWith('t', 'r1', { reason: 'HARASSMENT', statement: 'Demandes répétées après un refus.', days: 30 }));
  expect(byHandle).not.toHaveBeenCalled();
});

it('présentation d’un membre signalé : lue et retirable', async () => {
  (moderationApi.members as jest.Mock).mockResolvedValue(page([member({ bio: 'Vente de tortues' })]));
  const remove = jest.spyOn(moderationApi, 'removeBio').mockResolvedValue(undefined as never);
  show();
  await openTab(/Membres/);
  expect(await screen.findByText('Vente de tortues')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retirer la présentation' }));
  const dialog = await screen.findByRole('dialog', { name: 'Retirer la présentation de @tom' });
  fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'SPAM' } });
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'La vente d’animaux est exclue.' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Retirer la présentation' }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith('t', 'tom', { reason: 'SPAM', statement: 'La vente d’animaux est exclue.' }));
});

it('recours sur un message supprimé : l’extrait est là, et l’équipe sait qu’il ne reviendra pas', async () => {
  (moderationApi.appeals as jest.Mock).mockResolvedValue(page([appeal({ action: 'DELETE', targetType: 'MESSAGE', message: { body: 'Le message en cause', sentAt: NOW, context: [] } })]));
  show();
  await openTab(/Recours/);
  expect(await screen.findByText('Le message en cause')).toBeInTheDocument();
  expect(screen.getByText(/ne le rétablira pas dans la conversation/)).toBeInTheDocument();
});

it('recours contre une suppression : l’équipe sait que rien ne reviendra', async () => {
  (moderationApi.appeals as jest.Mock).mockResolvedValue(page([appeal({ action: 'DELETE' })]));
  show();
  await openTab(/Recours/);
  expect(await screen.findByText(/revenir sur la décision ne le rétablira pas/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Revenir sur la décision' }));
  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByText(/Le contenu supprimé ne reviendra pas/)).toBeInTheDocument();
  // « Annuler » ferme la fenêtre : l'action ne porte pas le même verbe, et le texte est une réponse.
  expect(within(dialog).getByRole('button', { name: 'Annuler' })).toBeInTheDocument();
  expect(within(dialog).queryByRole('button', { name: /^Annuler la/ })).not.toBeInTheDocument();
  expect(within(dialog).getByRole('textbox', { name: /^Votre réponse/ })).toBeInTheDocument();
  expect(within(dialog).queryByText(/ce qui pose problème/)).not.toBeInTheDocument();
});

it.each([
  ['OWN_CASE', /Ce recours est le vôtre/],
  ['SAME_OPERATOR', /Vous avez pris la décision contestée/],
] as const)('recours réservé à une autre personne (%s) : la raison remplace les boutons', async (blockedBy, reason) => {
  (moderationApi.appeals as jest.Mock).mockResolvedValue(page([appeal({ blockedBy })]));
  show();
  await openTab(/Recours/);
  expect(await screen.findByText(reason)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Maintenir la décision' })).not.toBeInTheDocument();
});

it('journal : une suspension en cours se lève, une décision passée non', async () => {
  const lift = jest.spyOn(moderationApi, 'liftSuspension').mockResolvedValue(undefined as never);
  (moderationApi.log as jest.Mock).mockResolvedValue({
    items: [logged({ id: 's1', action: 'SUSPEND', targetType: 'USER', canLift: true }), logged({ id: 'd2' })],
    nextCursor: null,
  });
  show();
  await openTab(/Journal/);
  expect(await screen.findByText('Droit de publier suspendu')).toBeInTheDocument();
  const buttons = screen.getAllByRole('button', { name: 'Lever la suspension' });
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0]);
  const dialog = await screen.findByRole('dialog', { name: 'Lever la suspension de @tom' });
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Suspension trop longue.' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Lever la suspension' }));
  await waitFor(() => expect(lift).toHaveBeenCalledWith('t', 's1', { statement: 'Suspension trop longue.' }));
});
