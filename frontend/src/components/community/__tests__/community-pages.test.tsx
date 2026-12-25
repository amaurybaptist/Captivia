import type { AnchorHTMLAttributes, ReactElement, ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import fr from '../../../../messages/fr.json';
import CommunityFeedPage from '@/app/[locale]/(app)/communaute/page';
import CommunityProfilePage from '@/app/[locale]/(app)/communaute/profil/page';
import { ApiError, api } from '@/lib/api';
import { communityApi, type ModerationDecision, type MyReport } from '@/lib/community';
import type { CommunitySession } from '../CommunityGate';
import { DecisionDetail, MyReports } from '../Decisions';
import { resetCommunityMemoryForTests } from '../communityMemory';
import { resetCommunityStatusForTests } from '../communityStatus';
import { NOW, Social, me, post, profile, session } from '../__fixtures__/social';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/communaute',
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: 't', isLoading: false }) }));
jest.mock('../CommunityGate', () => {
  const actual = jest.requireActual('../CommunityGate');
  return { __esModule: true, ...actual, default: ({ children }: { children: ReactNode }) => children };
});

const show = (node: ReactElement, value: CommunitySession = session) =>
  render(
    <Social messages={fr} value={value}>
      {node}
    </Social>,
  );
const suspended: CommunitySession = {
  ...session,
  me: { ...me, canPublish: false, reasons: ['COMMUNITY_SUSPENDED'], suspendedUntil: '2026-12-01T00:00:00.000Z', profile: { ...profile, suspendedUntil: '2026-12-01T00:00:00.000Z' } },
};

beforeEach(() => {
  resetCommunityStatusForTests();
  resetCommunityMemoryForTests();
  jest.spyOn(api, 'getProfile').mockResolvedValue({ role: 'USER' } as never);
  jest.spyOn(communityApi, 'unreadActivity').mockResolvedValue({ count: 0 });
  jest.spyOn(communityApi, 'unreadMessages').mockResolvedValue({ unread: 0, requests: 0 });
  jest.spyOn(communityApi, 'suggestions').mockResolvedValue({ members: [], topics: [] });
  jest.spyOn(api, 'getMyAnimals').mockResolvedValue([]);
});
afterEach(() => {
  jest.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('fil : recherche', () => {
  const field = () => screen.getByRole('searchbox', { name: 'Rechercher dans le fil' });
  const submit = () => fireEvent.submit(field().closest('form')!);

  it('cherche, garde la recherche dans l’adresse, dit quand rien ne correspond, puis revient au fil', async () => {
    const feed = jest.spyOn(communityApi, 'feed').mockImplementation(async (_token, filters) => ({ items: filters.q ? [] : [post()], nextCursor: null }));
    show(<CommunityFeedPage />);
    expect(await screen.findByText('Première sieste au soleil')).toBeInTheDocument();

    fireEvent.change(field(), { target: { value: '  axolotl ' } });
    submit();
    expect(await screen.findByRole('heading', { name: 'Rien pour «\u00a0axolotl\u00a0»' })).toBeInTheDocument();
    expect(feed).toHaveBeenLastCalledWith('t', { type: null, category: null, q: 'axolotl' }, null);
    expect(window.location.search).toBe('?q=axolotl');

    fireEvent.click(screen.getByRole('button', { name: 'Voir tout le fil' }));
    expect(await screen.findByText('Première sieste au soleil')).toBeInTheDocument();
    expect(window.location.search).toBe('');
    expect(field()).toHaveValue('');
  });

  it('une seule lettre : la règle est dite, aucune requête', async () => {
    const feed = jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: [post()], nextCursor: null });
    show(<CommunityFeedPage />);
    await screen.findByText('Première sieste au soleil');
    fireEvent.change(field(), { target: { value: 'a' } });
    submit();
    expect(screen.getByText('Écrivez au moins 2 lettres.')).toBeInTheDocument();
    expect(feed).toHaveBeenCalledTimes(1);
  });

  it('droit de publier suspendu : le bouton est inactif et la raison lui est reliée', async () => {
    jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: [post()], nextCursor: null });
    show(<CommunityFeedPage />, suspended);
    const publish = await screen.findByRole('button', { name: 'Publier' });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAccessibleDescription(/1 déc\. 2026/);
    expect(screen.queryByRole('link', { name: 'Publier' })).not.toBeInTheDocument();
  });
});

describe('profil : ce qui me parvient', () => {
  const box = (name: RegExp) => screen.getByRole('checkbox', { name });

  it('chaque case s’enregistre seule ; sans réponses, mentions ni messages, rien à annoncer sur les appareils', async () => {
    const save = jest.spyOn(communityApi, 'updateProfile').mockResolvedValue(profile);
    show(<CommunityProfilePage />);
    fireEvent.click(box(/Me prévenir aussi/));
    await waitFor(() => expect(save).toHaveBeenCalledWith('t', { notifyPush: true }));
    expect(await screen.findByText('Enregistré')).toBeInTheDocument();
    fireEvent.click(box(/^Les réponses/));
    await waitFor(() => expect(save).toHaveBeenLastCalledWith('t', { notifyReplies: false }));
    expect(box(/Me prévenir aussi/)).toBeEnabled();
    fireEvent.click(box(/^Les mentions/));
    await waitFor(() => expect(save).toHaveBeenLastCalledWith('t', { notifyMentions: false }));
    fireEvent.click(box(/^Les messages privés/));
    await waitFor(() => expect(save).toHaveBeenLastCalledWith('t', { notifyMessages: false }));
    expect(box(/Me prévenir aussi/)).toBeDisabled();
    expect(box(/Me prévenir aussi/)).not.toBeChecked();
  });

  it('échec : la case revient à sa valeur et la page le dit', async () => {
    jest.spyOn(communityApi, 'updateProfile').mockRejectedValue(new ApiError(500, 'boom'));
    show(<CommunityProfilePage />);
    fireEvent.click(box(/«\u00a0j'aime\u00a0»/));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(box(/«\u00a0j'aime\u00a0»/)).toBeChecked();
  });

  it('suspendu : pseudo et photo figés, avec la raison', () => {
    show(<CommunityProfilePage />, suspended);
    const save = screen.getByRole('button', { name: 'Enregistrer le pseudo' });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription(/1 déc\. 2026/);
    expect(screen.getByLabelText('Pseudo')).toBeDisabled();
  });
});

describe('décisions : dites honnêtement', () => {
  const decision = (overrides: Partial<ModerationDecision> = {}): ModerationDecision => ({
    id: 'd1',
    action: 'DELETE',
    targetType: 'POST',
    targetId: null,
    target: { type: 'POST', exists: false },
    reason: 'SPAM',
    statement: 'Publicité répétée.',
    automated: false,
    suspendedUntil: null,
    createdAt: NOW,
    appealStatus: 'NONE',
    appealDeadline: null,
    canAppeal: true,
    appealStatement: null,
    appealResolvedAt: null,
    contactEmail: null,
    ...overrides,
  });
  const open = (overrides: Partial<ModerationDecision>) => {
    jest.spyOn(communityApi, 'myDecision').mockResolvedValue(decision(overrides));
    show(<DecisionDetail id="d1" />);
  };

  it('suppression : le recours ne promet pas le retour du contenu', async () => {
    open({});
    expect(await screen.findByText(/Un contenu supprimé ne peut pas revenir/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Envoyer mon recours' })).toBeInTheDocument();
  });

  it('masquage : aucune mise en garde, il est réversible', async () => {
    open({ action: 'HIDE', targetId: 'post-1', target: { type: 'POST', exists: true } });
    expect(await screen.findByRole('heading', { name: 'Publication masquée' })).toBeInTheDocument();
    expect(screen.queryByText(/ne peut pas revenir/)).not.toBeInTheDocument();
  });

  it('recours accepté après une suppression : ce que le membre peut faire', async () => {
    open({ appealStatus: 'REVERSED', canAppeal: false, appealStatement: 'Vous aviez raison.', appealResolvedAt: NOW });
    expect(await screen.findByText(/Le contenu n'a pas pu être rétabli/)).toBeInTheDocument();
    expect(screen.getByText('Vous aviez raison.')).toBeInTheDocument();
  });

  it('masquage automatique : le texte de l’API, en français pour l’équipe, est remplacé par celui de l’app', async () => {
    open({ action: 'AUTO_HIDE', automated: true, statement: 'texte brut de l’API', targetId: 'post-1', target: { type: 'POST', exists: true } });
    expect(await screen.findByText(/Plusieurs membres ont signalé ce contenu/)).toBeInTheDocument();
    expect(screen.queryByText('texte brut de l’API')).not.toBeInTheDocument();
  });

  it.each([
    ['HIDE', 'Pseudo remplacé', 'Choisir un autre pseudo'],
    ['DELETE', 'Photo de profil retirée', 'Choisir une autre photo de profil'],
  ] as const)('profil (%s) : un titre propre et la suite à portée de main', async (action, title, next) => {
    open({ action, targetType: 'USER', target: { type: 'USER', exists: true } });
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: next })).toHaveAttribute('href', '/communaute/profil');
    expect(screen.queryByText(/Un contenu supprimé ne peut pas revenir/)).not.toBeInTheDocument();
  });
});

describe('mes signalements : la suite donnée', () => {
  const report = (overrides: Partial<MyReport>): MyReport => ({
    id: 'r1',
    targetType: 'POST',
    targetId: 'post-1',
    targetExists: true,
    reason: 'SPAM',
    status: 'OPEN',
    createdAt: NOW,
    resolvedAt: null,
    decision: null,
    ...overrides,
  });

  it('en cours, retiré, membre examiné, supprimé par son auteur ; la suite se charge', async () => {
    const decided = { action: 'HIDE', contentRemoved: true, reason: 'SPAM', decidedAt: NOW } as const;
    const load = jest
      .spyOn(communityApi, 'myReports')
      .mockResolvedValueOnce({
        items: [
          report({}),
          report({ id: 'r2', status: 'ACTIONED', decision: decided }),
          report({ id: 'r3', targetType: 'USER', targetId: null, targetHandle: 'tom', reason: 'IMPERSONATION', status: 'DISMISSED', decision: { ...decided, action: 'DISMISS', contentRemoved: false, reason: null } }),
          report({ id: 'r4', targetId: null, targetExists: false, status: 'DISMISSED' }),
        ],
        nextCursor: 'c1',
      })
      .mockResolvedValueOnce({ items: [report({ id: 'r5', targetType: 'COMMENT', reason: 'HARASSMENT' })], nextCursor: null });
    show(<MyReports />);
    const list = await screen.findByRole('list');
    const rows = within(list).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent("En cours d'examen");
    expect(within(rows[0]).getByRole('link', { name: 'Voir le contenu' })).toHaveAttribute('href', '/communaute/publication/post-1');
    expect(rows[1]).toHaveTextContent('Contenu retiré. Motif retenu : Spam ou publicité.');
    expect(rows[2]).toHaveTextContent("@tom · Usurpation d'identité");
    expect(rows[2]).toHaveTextContent("Le profil a été examiné, aucune mesure n'a été prise.");
    expect(rows[3]).toHaveTextContent('Supprimé par son auteur avant notre décision.');
    fireEvent.click(screen.getByRole('button', { name: 'Voir plus' }));
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(5));
    expect(load).toHaveBeenLastCalledWith('t', 'c1');
  });
});
