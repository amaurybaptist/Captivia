import type { AnchorHTMLAttributes, ReactElement, ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import de from '../../../../messages/de.json';
import fr from '../../../../messages/fr.json';
import CommunityFollowingPage from '@/app/[locale]/(app)/communaute/abonnements/page';
import CommunitySavedPage from '@/app/[locale]/(app)/communaute/enregistrements/page';
import CommunityComposePage from '@/app/[locale]/(app)/communaute/nouvelle/page';
import CommunityFeedPage from '@/app/[locale]/(app)/communaute/page';
import CommunityProfilePage from '@/app/[locale]/(app)/communaute/profil/page';
import CommunityTopicPage from '@/app/[locale]/(app)/communaute/theme/[id]/page';
import CommunityMemberPage from '@/app/[locale]/(app)/communaute/u/[handle]/page';
import { ApiError, api } from '@/lib/api';
import { communityApi, type MemberItem, type PublicProfile, type TopicDetail, type TopicItem } from '@/lib/community';
import type { CommunitySession } from '../CommunityGate';
import { RichText } from '../RichText';
import { resetCommunityMemoryForTests } from '../communityMemory';
import { resetCommunityStatusForTests } from '../communityStatus';
import { NOW, Social, me, media, post, profile, session } from '../__fixtures__/social';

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
let address = '';
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(address) }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: 't', isLoading: false }) }));
jest.mock('../CommunityGate', () => {
  const actual = jest.requireActual('../CommunityGate');
  return { __esModule: true, ...actual, default: ({ children }: { children: ReactNode }) => children };
});
const mockShare = jest.fn<Promise<string>, [unknown]>(async () => 'copied');
jest.mock('@/lib/share-page', () => ({ shareWebPage: (page: unknown) => mockShare(page) }));

const tom: MemberItem = { handle: 'tom', avatarUrl: null, bio: 'Deux geckos et un jardin', followedByMe: false };
const gecko: TopicItem = { speciesId: 2445, species: 'Gecko léopard', names: { fr: 'Gecko léopard', de: 'Leopardgecko' }, scientificName: 'Eublepharis macularius', followedByMe: false };
const guest: CommunitySession = { ...session, isGuest: true, me: { ...me, profile: null, canPublish: false, reasons: ['GUEST_ACCOUNT'] } };

const show = (node: ReactElement, value: CommunitySession = session, messages: Record<string, unknown> = fr, locale = 'fr') =>
  render(
    <Social messages={messages} locale={locale} value={value}>
      {node}
    </Social>,
  );
/** Page à paramètre asynchrone : rendue une fois le paramètre lu. */
const open = async (node: ReactElement, value: CommunitySession = session) => {
  await act(async () => {
    show(node, value);
  });
};

beforeEach(() => {
  address = '';
  localStorage.setItem('captivia.community.welcome', '1');
  sessionStorage.clear();
  resetCommunityStatusForTests();
  resetCommunityMemoryForTests();
  mockShare.mockClear();
  jest.spyOn(api, 'getProfile').mockResolvedValue({ role: 'USER' } as never);
  jest.spyOn(api, 'getMyAnimals').mockResolvedValue([]);
  jest.spyOn(communityApi, 'unreadActivity').mockResolvedValue({ count: 0 });
  jest.spyOn(communityApi, 'unreadMessages').mockResolvedValue({ unread: 0, requests: 0 });
  jest.spyOn(communityApi, 'suggestions').mockResolvedValue({ members: [], topics: [] });
});
afterEach(() => {
  jest.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('mentions et mots-clés', () => {
  const links = () => screen.queryAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]);

  it('seuls les pseudos connus et les mots-clés deviennent des liens, toujours internes', () => {
    show(<RichText text="Merci @Lea. et @inconnu : #mue réussie, voir https://exemple.org/#ancre ou moi@lea.fr #2024" mentions={['lea']} />);
    expect(links()).toEqual([
      ['@Lea', '/communaute/u/Lea'],
      ['#mue', '/communaute?q=%23mue'],
    ]);
    expect(document.body).toHaveTextContent('Merci @Lea. et @inconnu : #mue réussie, voir https://exemple.org/#ancre ou moi@lea.fr #2024');
  });

  it('du balisage reste du texte, même autour d’une mention', () => {
    show(<RichText text={'<b>@lea</b> <img src=x onerror=alert(1)>'} mentions={['lea']} />);
    expect(document.querySelector('b, img')).toBeNull();
    expect(links()).toEqual([['@lea', '/communaute/u/lea']]);
  });
});

describe('premier passage', () => {
  it('trois repères, refermés pour de bon ; le fil vide reste accueillant', async () => {
    localStorage.clear();
    jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: [], nextCursor: null });
    const { unmount } = show(<CommunityFeedPage />);
    expect(screen.getByRole('heading', { name: 'Bienvenue dans la communauté' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Le fil attend sa première photo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "C'est compris" }));
    expect(screen.queryByRole('heading', { name: 'Bienvenue dans la communauté' })).not.toBeInTheDocument();
    unmount();
    show(<CommunityFeedPage />);
    await screen.findByRole('heading', { name: 'Le fil attend sa première photo' });
    expect(screen.queryByRole('heading', { name: 'Bienvenue dans la communauté' })).not.toBeInTheDocument();
  });

  it('sans profil : une seule invitation à le créer, dans l’accueil', async () => {
    localStorage.clear();
    jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: [post()], nextCursor: null });
    show(<CommunityFeedPage />, { ...session, me: { ...me, profile: null, canPublish: false, reasons: ['COMMUNITY_PROFILE_REQUIRED'] } });
    await screen.findByText('Première sieste au soleil');
    expect(screen.getAllByRole('link', { name: 'Créer mon profil' })).toHaveLength(1);
  });
});

describe('fil « Abonnements »', () => {
  it('vide : des espèces et des membres à suivre, puis le fil se relit', async () => {
    jest.spyOn(communityApi, 'suggestions').mockResolvedValue({ members: [tom], topics: [gecko] });
    const feed = jest.spyOn(communityApi, 'feed').mockImplementation(async (_t, filters) => ({ items: filters.scope === 'following' && !followed ? [] : [post()], nextCursor: null }));
    const follow = jest.spyOn(communityApi, 'follow').mockResolvedValue({ following: true } as never);
    let followed = false;
    show(<CommunityFeedPage />);
    await screen.findByText('Première sieste au soleil');
    fireEvent.click(screen.getByRole('button', { name: 'Abonnements' }));
    expect(await screen.findByRole('heading', { name: 'Votre fil se compose ici' })).toBeInTheDocument();
    expect(feed).toHaveBeenLastCalledWith('t', { type: null, category: null, q: null, scope: 'following' }, null);
    expect(window.location.search).toBe('?fil=abonnements');
    expect(await screen.findByRole('button', { name: 'Suivre Gecko léopard' })).toBeInTheDocument();

    followed = true;
    fireEvent.click(screen.getByRole('button', { name: 'Suivre @tom' }));
    await waitFor(() => expect(follow).toHaveBeenCalledWith('t', 'tom'));
    expect(await screen.findByRole('button', { name: 'Suivi : ne plus suivre @tom' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Voir mon fil' }));
    expect(await screen.findByText('Première sieste au soleil')).toBeInTheDocument();
  });

  it('invité : rien à suivre, donc pas de second fil', async () => {
    jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: [post()], nextCursor: null });
    show(<CommunityFeedPage />, guest);
    await screen.findByText('Première sieste au soleil');
    expect(screen.queryByRole('group', { name: 'Choisir le fil' })).not.toBeInTheDocument();
  });

  it('refus en suivant : le bouton revient et la raison est dite', async () => {
    jest.spyOn(communityApi, 'suggestions').mockResolvedValue({ members: [], topics: [gecko] });
    jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: [], nextCursor: null });
    jest.spyOn(communityApi, 'followTopic').mockRejectedValue(new ApiError(400, 'too many', 'COMMUNITY_TOO_MANY_TOPICS'));
    show(<CommunityFeedPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Suivre Gecko léopard' }));
    expect(await screen.findByText('Vous suivez déjà 100 thèmes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suivre Gecko léopard' })).toBeInTheDocument();
  });
});

describe('recherche', () => {
  it('membres puis espèces, dans la même recherche', async () => {
    address = 'q=gecko';
    jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: [post()], nextCursor: null });
    const members = jest.spyOn(communityApi, 'searchMembers').mockResolvedValue({ items: [tom], nextCursor: null });
    const topics = jest.spyOn(communityApi, 'topics').mockResolvedValue({ items: [gecko] });
    show(<CommunityFeedPage />);
    await screen.findByText('Première sieste au soleil');
    fireEvent.click(screen.getByRole('button', { name: 'Membres' }));
    expect(await screen.findByRole('link', { name: '@tom' })).toHaveAttribute('href', '/communaute/u/tom');
    expect(members).toHaveBeenCalledWith('t', 'gecko', null);
    expect(window.location.search).toBe('?q=gecko&dans=membres');
    fireEvent.click(screen.getByRole('button', { name: 'Espèces' }));
    expect(await screen.findByRole('link', { name: /Gecko léopard/ })).toHaveAttribute('href', '/communaute/theme/2445');
    expect(topics).toHaveBeenCalledTimes(1);
    expect(members).toHaveBeenCalledTimes(1);
  });

  it('aucun membre : quoi essayer ensuite', async () => {
    address = 'q=zzz&dans=membres';
    jest.spyOn(communityApi, 'searchMembers').mockResolvedValue({ items: [], nextCursor: null });
    show(<CommunityFeedPage />);
    expect(await screen.findByText(/Aucun pseudo ne contient ces lettres/)).toBeInTheDocument();
  });
});

describe('listes d’abonnements', () => {
  it('retirer un abonné : il quitte la liste', async () => {
    address = 'vue=abonnes';
    jest.spyOn(communityApi, 'followers').mockResolvedValue({ items: [tom], nextCursor: null });
    const remove = jest.spyOn(communityApi, 'removeFollower').mockResolvedValue(undefined as never);
    show(<CommunityFollowingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer @tom de mes abonnés' }));
    expect(await screen.findByRole('heading', { name: "Pas encore d'abonné" })).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith('t', 'tom');
  });

  it('enregistrements : une publication retirée reste sous les yeux jusqu’à la prochaine visite', async () => {
    jest.spyOn(communityApi, 'saved').mockResolvedValue({ items: [post({ savedByMe: true, isMine: false })], nextCursor: null });
    const unsave = jest.spyOn(communityApi, 'unsave').mockResolvedValue({ saved: false } as never);
    show(<CommunitySavedPage />);
    const button = await screen.findByRole('button', { name: 'Enregistrer cette publication' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button);
    await waitFor(() => expect(unsave).toHaveBeenCalledWith('t', 'post-1'));
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Première sieste au soleil')).toBeInTheDocument();
  });
});

describe('thème', () => {
  const detail: TopicDetail = { ...gecko, category: 'REPTILE', postCount: 0, followerCount: 3 };
  const page = () => <CommunityTopicPage params={Promise.resolve({ locale: 'fr', id: '2445' })} />;

  it('vide : inviter à publier dans ce thème ; suivre met le compte à jour', async () => {
    jest.spyOn(communityApi, 'topic').mockResolvedValue(detail);
    const feed = jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: [], nextCursor: null });
    jest.spyOn(communityApi, 'followTopic').mockResolvedValue({ following: true } as never);
    await open(page());
    expect(await screen.findByRole('heading', { level: 1, name: /Gecko léopard/ })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Publier dans ce thème' })).toHaveAttribute('href', '/communaute/nouvelle?theme=2445');
    expect(feed).toHaveBeenCalledWith('t', { speciesId: '2445', type: null }, null);
    fireEvent.click(screen.getByRole('button', { name: 'Suivre Gecko léopard' }));
    expect(await screen.findByText(/4 abonnés/)).toBeInTheDocument();
  });

  it('espèce inconnue : introuvable, avec une sortie', async () => {
    jest.spyOn(communityApi, 'topic').mockRejectedValue(new ApiError(404, 'nope', 'COMMUNITY_NOT_FOUND'));
    await open(page());
    expect(await screen.findByRole('heading', { name: 'Thème introuvable' })).toBeInTheDocument();
  });
});

describe('profil d’un membre', () => {
  const member: PublicProfile = {
    handle: 'tom',
    avatarUrl: null,
    bio: 'Deux geckos',
    memberSince: NOW,
    postCount: 1,
    followerCount: 4,
    followingCount: 1,
    followedByMe: false,
    followsMe: true,
    canMessage: true,
    animals: [{ name: 'Olive', speciesId: 2445, species: 'Gecko léopard', scientificName: 'Eublepharis macularius', photoUrl: null }],
    isMe: false,
  };
  const page = () => <CommunityMemberPage params={Promise.resolve({ locale: 'fr', handle: 'tom' })} />;

  it('présentation, animaux, photos, écrire, partager l’adresse du site', async () => {
    jest.spyOn(communityApi, 'publicProfile').mockResolvedValue(member);
    const posts = jest.spyOn(communityApi, 'userPosts').mockResolvedValue({ items: [post({ media: [media('m1')], isMine: false })], nextCursor: null });
    await open(page());
    expect(await screen.findByText('Deux geckos')).toBeInTheDocument();
    expect(screen.getByText('Vous suit')).toBeInTheDocument();
    expect(screen.getByText('Olive')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Écrire' })).toHaveAttribute('href', '/communaute/messages/tom');
    fireEvent.click(screen.getAllByRole('button', { name: 'Partager' })[0]);
    await waitFor(() => expect(mockShare).toHaveBeenCalledWith({ locale: 'fr', path: '/communaute/u/tom', title: '@tom dans la communauté Captivia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Photos' }));
    const wall = await screen.findByRole('list', { name: 'Photos de @tom' });
    expect(within(wall).getAllByRole('link')[0]).toHaveAttribute('href', '/communaute/publication/post-1');
    expect(posts).toHaveBeenCalledWith('t', 'tom', null, 'PHOTO');
  });

  it('ne reçoit pas de messages : pas de bouton qui refuserait', async () => {
    jest.spyOn(communityApi, 'publicProfile').mockResolvedValue({ ...member, canMessage: false });
    jest.spyOn(communityApi, 'userPosts').mockResolvedValue({ items: [], nextCursor: null });
    await open(page());
    await screen.findByText('Deux geckos');
    expect(screen.queryByRole('link', { name: 'Écrire' })).not.toBeInTheDocument();
  });
});

describe('mon profil', () => {
  it('présentation : enregistrée, puis effacée par un texte vide', async () => {
    const save = jest.spyOn(communityApi, 'updateProfile').mockResolvedValue(profile);
    show(<CommunityProfilePage />, { ...session, me: { ...me, profile: { ...profile, bio: 'Avant' } } });
    const field = screen.getByLabelText('Présentation');
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la présentation' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith('t', { bio: null }));
  });

  it('suspendu : la présentation s’efface encore, mais ne se réécrit pas', () => {
    show(<CommunityProfilePage />, { ...session, me: { ...me, canPublish: false, reasons: ['COMMUNITY_SUSPENDED'], suspendedUntil: '2026-12-01T00:00:00.000Z', profile: { ...profile, bio: 'Avant', suspendedUntil: '2026-12-01T00:00:00.000Z' } } });
    const save = screen.getByRole('button', { name: 'Enregistrer la présentation' });
    fireEvent.change(screen.getByLabelText('Présentation'), { target: { value: 'Après' } });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Présentation'), { target: { value: '' } });
    expect(save).toBeEnabled();
  });

  it('animaux montrés : aucun par défaut, choisis un à un ; un échec rétablit la case', async () => {
    jest.spyOn(api, 'getMyAnimals').mockResolvedValue([{ id: 'a1', name: 'Olive' }, { id: 'a2', name: 'Nino' }] as never);
    const save = jest.spyOn(communityApi, 'updateProfile').mockResolvedValueOnce(profile).mockRejectedValueOnce(new ApiError(500, 'boom'));
    show(<CommunityProfilePage />);
    const olive = await screen.findByRole('checkbox', { name: 'Olive' });
    expect(olive).not.toBeChecked();
    fireEvent.click(olive);
    await waitFor(() => expect(save).toHaveBeenCalledWith('t', { shownAnimalIds: ['a1'] }));
    const nino = screen.getByRole('checkbox', { name: 'Nino' });
    await waitFor(() => expect(nino).toBeEnabled());
    fireEvent.click(nino);
    await waitFor(() => expect(save).toHaveBeenCalledWith('t', { shownAnimalIds: ['a1', 'a2'] }));
    await waitFor(() => expect(nino).not.toBeChecked());
    expect(olive).toBeChecked();
  });

  it('qui peut m’écrire', async () => {
    const save = jest.spyOn(communityApi, 'updateProfile').mockResolvedValue(profile);
    show(<CommunityProfilePage />);
    expect(screen.getByRole('radio', { name: /Tous les membres/ })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: /Personne/ }));
    await waitFor(() => expect(save).toHaveBeenCalledWith('t', { messagePolicy: 'NOBODY' }));
  });
});

describe('publier dans un thème', () => {
  it('espèce choisie par son nom, envoyée avec la publication', async () => {
    address = 'type=questions';
    const topics = jest.spyOn(communityApi, 'topics').mockResolvedValue({ items: [gecko] });
    const create = jest.spyOn(communityApi, 'createPost').mockResolvedValue({ id: 'p9' } as never);
    show(<CommunityComposePage />);
    fireEvent.change(screen.getByLabelText('De quelle espèce parlez-vous ?'), { target: { value: 'gecko' } });
    fireEvent.click(await screen.findByRole('button', { name: /Gecko léopard/ }));
    expect(topics).toHaveBeenCalledWith('t', 'gecko');
    fireEvent.change(screen.getByLabelText(/Votre question/), { target: { value: 'Il refuse de manger depuis deux jours, est-ce la mue ?' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Publier|Poser)/ }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('t', expect.objectContaining({ type: 'QUESTION', speciesId: 2445 })));
  });

  it('depuis un thème : l’espèce est déjà choisie, et se retire', async () => {
    address = 'theme=2445';
    jest.spyOn(communityApi, 'topic').mockResolvedValue({ ...gecko, category: 'REPTILE', postCount: 0, followerCount: 0 });
    show(<CommunityComposePage />);
    fireEvent.click(await screen.findByRole('button', { name: "Retirer l'espèce : Gecko léopard" }));
    expect(screen.getByLabelText('De quelle espèce parlez-vous ?')).toBeInTheDocument();
  });
});

it('en allemand : le nom de l’espèce et les boutons suivent la langue', async () => {
  address = 'q=gecko&dans=themes';
  jest.spyOn(communityApi, 'topics').mockResolvedValue({ items: [gecko] });
  show(<CommunityFeedPage />, session, de, 'de');
  expect(await screen.findByRole('button', { name: 'Folgen: Leopardgecko' })).toBeInTheDocument();
});
