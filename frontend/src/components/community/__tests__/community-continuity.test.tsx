import type { AnchorHTMLAttributes, ReactElement, ReactNode } from 'react';
import { Suspense, useLayoutEffect } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import fr from '../../../../messages/fr.json';
import CommunityFeedPage from '@/app/[locale]/(app)/communaute/page';
import NewCommunityPostPage from '@/app/[locale]/(app)/communaute/nouvelle/page';
import CommunityPostPage from '@/app/[locale]/(app)/communaute/publication/[id]/page';
import { ApiError, api } from '@/lib/api';
import { communityApi, type CommunityPost, type PostDetail } from '@/lib/community';
import { prepareCommunityImage } from '@/lib/image';
import { Social, comment, media, post, session } from '../__fixtures__/social';
import { FEED_MEMORY_MS, feedPath, recallFeed, rememberFeed, resetCommunityMemoryForTests } from '../communityMemory';
import { FeedBackLink } from '../CommunityNav';
import { resetCommunityStatusForTests } from '../communityStatus';
import { LoadMore } from '../useCursorList';

// D'une page à l'autre : le fil retrouvé, le brouillon gardé, l'erreur montrée là où elle est.
const push = jest.fn();
const replace = jest.fn();
let search = '';

jest.unmock('next-intl');
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }));
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => ({ push, replace }),
  usePathname: () => '/communaute',
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: 't', isLoading: false }) }));
jest.mock('@/lib/image', () => ({ ...jest.requireActual('@/lib/image'), prepareCommunityImage: jest.fn() }));
jest.mock('../CommunityGate', () => {
  const actual = jest.requireActual('../CommunityGate');
  return { __esModule: true, ...actual, default: ({ children }: { children: ReactNode }) => children };
});

const show = (node: ReactElement) => render(<Social messages={fr}>{node}</Social>);
const detail = (overrides: Partial<PostDetail> = {}): PostDetail => ({ ...post(), comments: { items: [], nextCursor: null }, ...overrides }) as PostDetail;
const openPost = async (id: string) => {
  let view: ReturnType<typeof render>;
  await act(async () => {
    view = show(
      <Suspense>
        <CommunityPostPage params={Promise.resolve({ locale: 'fr', id })} />
      </Suspense>,
    );
  });
  return view!;
};

beforeEach(() => {
  search = '';
  push.mockClear();
  replace.mockClear();
  sessionStorage.clear();
  localStorage.clear();
  resetCommunityStatusForTests();
  resetCommunityMemoryForTests();
  window.scrollTo = jest.fn() as never;
  jest.spyOn(api, 'getProfile').mockResolvedValue({ role: 'USER' } as never);
  jest.spyOn(api, 'getMyAnimals').mockResolvedValue([] as never);
  jest.spyOn(communityApi, 'unreadActivity').mockResolvedValue({ count: 0 });
});
afterEach(() => {
  jest.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('retour au fil', () => {
  const two: CommunityPost[] = [post({ id: 'a', body: 'Le coq du matin', isMine: false }), post({ id: 'b', body: 'Le lapin du soir', isMine: false })];

  it('même liste, même endroit, sans tout relire ; une autre page du volet le relit', async () => {
    const feed = jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: two, nextCursor: null });
    const first = show(<CommunityFeedPage />);
    await screen.findByText('Le lapin du soir');
    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true });
    fireEvent.scroll(window);
    first.unmount();
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });

    show(<CommunityFeedPage />);
    // Au premier rendu, sans gabarit de chargement.
    expect(screen.getByText('Le lapin du soir')).toBeInTheDocument();
    expect(feed).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 640));
  });

  it('la publication se dessine avant que le fil ne s’efface : elle en connaît déjà les filtres, et la remontée en haut de page ne compte pas', async () => {
    search = 'type=questions';
    jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: two, nextCursor: null });
    const { rerender } = show(<CommunityFeedPage />);
    await screen.findByText('Le lapin du soir');
    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true });
    fireEvent.scroll(window);
    // Le cadriciel remonte en haut de page dès la pose du nouvel écran.
    function NextScreen() {
      useLayoutEffect(() => {
        Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
        window.dispatchEvent(new Event('scroll'));
      }, []);
      return <FeedBackLink>Retour au fil</FeedBackLink>;
    }
    rerender(
      <Social messages={fr}>
        <NextScreen />
      </Social>,
    );
    expect(screen.getByRole('link', { name: 'Retour au fil' })).toHaveAttribute('href', '/communaute?type=questions');
    expect(recallFeed('u1', '?type=questions')?.scrollY).toBe(640);
  });

  it('un autre compte, d’autres filtres ou une demi-heure plus tard : rien n’est repris', () => {
    rememberFeed({ userId: 'u1', at: Date.now(), query: '?type=questions', items: two, cursor: null, scrollY: 0 });
    expect(recallFeed('u1', '?type=questions')?.items).toHaveLength(2);
    expect(recallFeed('u1', '')).toBeNull();
    expect(recallFeed('autre', '?type=questions')).toBeNull();
    expect(feedPath('u1')).toBe('/communaute?type=questions');
    expect(feedPath('autre')).toBe('/communaute');
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + FEED_MEMORY_MS);
    expect(recallFeed('u1', '?type=questions')).toBeNull();
    expect(feedPath('u1')).toBe('/communaute');
  });

  it('revenir au fil ne le rajeunit pas : il se relit une demi-heure après sa lecture', async () => {
    const feed = jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: two, nextCursor: null });
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now');
    for (const minutes of [0, 12, 24]) {
      clock.mockReturnValue(start + minutes * 60_000);
      const visit = show(<CommunityFeedPage />);
      await screen.findByText('Le lapin du soir');
      visit.unmount();
    }
    expect(feed).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(start + 36 * 60_000);
    show(<CommunityFeedPage />);
    await screen.findByText('Le lapin du soir');
    expect(feed).toHaveBeenCalledTimes(2);
  });

  it('l’échec de la suite reste avec ses filtres', async () => {
    const feed = jest.spyOn(communityApi, 'feed').mockResolvedValueOnce({ items: two, nextCursor: 'c1' });
    show(<CommunityFeedPage />);
    await screen.findByText('Le lapin du soir');
    feed.mockRejectedValueOnce(new ApiError(500, 'boom'));
    fireEvent.click(screen.getByRole('button', { name: 'Voir plus' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Un problème est survenu');
    feed.mockResolvedValueOnce({ items: [post({ id: 'q', body: 'Que mange-t-il ?', type: 'QUESTION' })], nextCursor: 'c2' });
    fireEvent.click(screen.getByRole('button', { name: 'Questions' }));
    await screen.findByText('Que mange-t-il ?');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('aimer sur la page de la publication se voit dans le fil retrouvé, dont le lien garde les filtres', async () => {
    rememberFeed({ userId: 'u1', at: Date.now(), query: '?type=questions', items: two, cursor: null, scrollY: 0 });
    jest.spyOn(communityApi, 'post').mockResolvedValue(detail({ ...two[0] }));
    jest.spyOn(communityApi, 'like').mockResolvedValue({ likeCount: 5 } as never);
    await openPost('a');
    expect(screen.getByRole('link', { name: 'Retour au fil' })).toHaveAttribute('href', '/communaute?type=questions');
    const like = await screen.findByRole('button', { name: "J'aime (0)" });
    like.focus();
    fireEvent.click(like);
    await waitFor(() => expect(recallFeed('u1', '?type=questions')?.items[0]).toMatchObject({ likedByMe: true, likeCount: 5 }));
    // Le bouton n'est pas remplacé : le clavier reste dessus.
    expect(screen.getByRole('button', { name: "J'aime (5)" })).toHaveFocus();
  });

  it('publication supprimée : elle quitte le fil retrouvé, filtres compris', async () => {
    rememberFeed({ userId: 'u1', at: Date.now(), query: '?type=questions', items: [post({ id: 'a' }), two[1]], cursor: null, scrollY: 0 });
    jest.spyOn(communityApi, 'post').mockResolvedValue(detail({ id: 'a', isMine: true }));
    jest.spyOn(communityApi, 'deletePost').mockResolvedValue(undefined as never);
    await openPost('a');
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer la publication' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Supprimer la publication' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/communaute?type=questions'));
    expect(recallFeed('u1', '?type=questions')?.items.map((p) => p.id)).toEqual(['b']);
  });

  it('l’adresse change sans quitter la page : les filtres la suivent', async () => {
    search = 'type=questions';
    const feed = jest.spyOn(communityApi, 'feed').mockResolvedValue({ items: two, nextCursor: null });
    const { rerender } = show(<CommunityFeedPage />);
    await screen.findByText('Le lapin du soir');
    expect(screen.getByRole('button', { name: 'Questions' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: 'Publier' })).toHaveAttribute('href', '/communaute/nouvelle?type=questions');
    search = '';
    rerender(
      <Social messages={fr}>
        <CommunityFeedPage />
      </Social>,
    );
    await waitFor(() => expect(feed).toHaveBeenLastCalledWith('t', { type: null, category: null, q: null }, null));
    expect(screen.getByRole('button', { name: 'Tout' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('page d’une publication', () => {
  it('l’auteur modifie et supprime depuis la carte ; un autre membre bloque et signale', async () => {
    jest.spyOn(communityApi, 'post').mockResolvedValue(detail());
    const { unmount } = await openPost('post-1');
    expect(await screen.findByRole('button', { name: 'Modifier la publication' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Signaler cette publication' })).not.toBeInTheDocument();
    unmount();
    (communityApi.post as jest.Mock).mockResolvedValue(detail({ isMine: false, author: { handle: 'tom', avatarUrl: null } }));
    await openPost('post-1');
    expect(await screen.findByRole('button', { name: 'Bloquer @tom' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Signaler cette publication' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier la publication' })).not.toBeInTheDocument();
  });

  it('masquée : le bandeau ouvre la décision elle-même, sans invitation à répondre', async () => {
    jest.spyOn(communityApi, 'post').mockResolvedValue(detail({ status: 'HIDDEN_MODERATOR', decisionId: 'd9' }));
    await openPost('post-1');
    expect(await screen.findByRole('link', { name: 'Voir la décision' })).toHaveAttribute('href', '/communaute/decisions/d9');
    expect(screen.queryByRole('heading', { name: /Réponses/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Un mot gentil/)).not.toBeInTheDocument();
  });

  it('adresse mal formée : introuvable, pas une panne', async () => {
    jest.spyOn(communityApi, 'post').mockRejectedValue(new ApiError(400, 'Validation failed (uuid is expected)'));
    await openPost('nimporte');
    expect(await screen.findByRole('heading', { name: 'Publication introuvable' })).toBeInTheDocument();
  });

  it('zéro réponse ne se compte pas', async () => {
    jest.spyOn(communityApi, 'post').mockResolvedValue(detail());
    const { unmount } = await openPost('post-1');
    expect(await screen.findByRole('heading', { name: 'Réponses' })).toBeInTheDocument();
    unmount();
    (communityApi.post as jest.Mock).mockResolvedValue(detail({ commentCount: 1, comments: { items: [comment()], nextCursor: null } }));
    await openPost('post-1');
    expect(await screen.findByRole('heading', { name: '1 réponse' })).toBeInTheDocument();
  });
});

describe('nouvelle publication', () => {
  const pick = async () => {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(['x'], 'kaa.jpg', { type: 'image/jpeg' })] } });
    });
  };

  beforeEach(() => {
    Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:local'), revokeObjectURL: jest.fn() });
    (prepareCommunityImage as jest.Mock).mockResolvedValue({ blob: new Blob(['x']), filename: 'kaa.webp', converted: false });
  });

  it('depuis les questions, le formulaire est déjà celui d’une question', () => {
    search = 'type=questions';
    show(<NewCommunityPostPage />);
    expect(screen.getByRole('radio', { name: /Une question/ })).toBeChecked();
    expect(screen.getByLabelText(/Votre question/)).toBeInTheDocument();
  });

  it('envoi incomplet : le focus va à ce qui manque', async () => {
    show(<NewCommunityPostPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Publier' }));
    const add = screen.getByRole('button', { name: 'Ajouter une photo' });
    await waitFor(() => expect(add).toHaveFocus());
    expect(add).toHaveAccessibleDescription(/Ajoutez au moins une photo/);
    fireEvent.click(screen.getByRole('radio', { name: /Une question/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Publier' }));
    await waitFor(() => expect(screen.getByLabelText(/Votre question/)).toHaveFocus());
  });

  it('le texte survit à un rechargement, pas à un changement de compte', () => {
    const first = show(<NewCommunityPostPage />);
    fireEvent.click(screen.getByRole('radio', { name: /Une question/ }));
    fireEvent.change(screen.getByLabelText(/Votre question/), { target: { value: 'Ma tortue ne mange plus' } });
    first.unmount();
    const second = show(<NewCommunityPostPage />);
    expect(screen.getByLabelText(/Votre question/)).toHaveValue('Ma tortue ne mange plus');
    second.unmount();
    const other = { ...session, me: { ...session.me, profile: { ...session.me.profile!, handle: 'tom' } } };
    render(
      <Social messages={fr} value={other}>
        <NewCommunityPostPage />
      </Social>,
    );
    expect(screen.getByLabelText('Légende')).toHaveValue('');
  });

  it('échec à la publication : un nouvel essai ne renvoie pas la photo, puis le brouillon s’efface', async () => {
    const upload = jest.spyOn(communityApi, 'uploadMedia').mockResolvedValue(media('m1'));
    const create = jest.spyOn(communityApi, 'createPost').mockRejectedValueOnce(new ApiError(500, 'boom')).mockResolvedValueOnce(post({ id: 'neuve' }));
    show(<NewCommunityPostPage />);
    await pick();
    fireEvent.change(await screen.findByLabelText('Légende'), { target: { value: 'Kaa au soleil' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publier' }));
    expect(await screen.findByText('Un problème est survenu')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Publier' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/communaute/publication/neuve'));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenLastCalledWith('t', expect.objectContaining({ mediaIds: ['m1'] }));
    expect(sessionStorage.length).toBe(0);
  });
});

describe('suite d’une liste', () => {
  const list = (props: Partial<Parameters<typeof LoadMore>[0]> = {}) => (
    <Social messages={fr}>
      <LoadMore count={3} hasMore loading={false} error={null} onLoadMore={jest.fn()} {...props} />
    </Social>
  );

  it('la case du fil ne vaut pas pour une liste qui ne la propose pas', async () => {
    const observe = jest.fn();
    Object.assign(window, {
      IntersectionObserver: class {
        observe = observe;
        disconnect = jest.fn();
      },
    });
    localStorage.setItem('captivia.community.autoload', '1');
    const { unmount } = render(list());
    await waitFor(() => expect(observe).toHaveBeenCalled());
    unmount();
    observe.mockClear();
    render(list({ allowAuto: false }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(observe).not.toHaveBeenCalled();
  });

  it('« à jour » ne se dit que d’une liste de nouveautés', () => {
    const { rerender } = render(list({ hasMore: false }));
    expect(screen.queryByText('Vous êtes à jour.')).not.toBeInTheDocument();
    rerender(list({ hasMore: false, endMark: true }));
    expect(screen.getByText('Vous êtes à jour.')).toBeInTheDocument();
  });
});
