import type { AnchorHTMLAttributes, ReactElement, ReactNode } from 'react';
import { cleanup, act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import de from '../../../../messages/de.json';
import fr from '../../../../messages/fr.json';
import { ApiError, api } from '@/lib/api';
import { communityApi, moderationApi } from '@/lib/community';
import type { CommunitySession } from '../CommunityGate';
import CommunityNav from '../CommunityNav';
import { CommentItem, type CommentActions } from '../Comments';
import EditPostModal from '../EditPostModal';
import { PhotoGrid, closestRatio } from '../Photos';
import PostCard from '../PostCard';
import ReportModal from '../ReportModal';
import { refreshCommunityStatus, resetCommunityStatusForTests, setUnreadActivity } from '../communityStatus';
import { Social, comment, media, post, session } from '../__fixtures__/social';

// Les vrais textes : pluriels, noms accessibles et langues compris.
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

const show = (node: ReactElement, value: CommunitySession = session) =>
  render(
    <Social messages={fr} value={value}>
      {node}
    </Social>,
  );

afterEach(() => jest.restoreAllMocks());

describe('photos entières', () => {
  it('le cadre suit le format de la photo : portrait, carré, paysage, panoramique', () => {
    expect(closestRatio({ width: 1080, height: 1440 })).toBe('3/4');
    expect(closestRatio({ width: 1080, height: 1920 })).toBe('3/4');
    expect(closestRatio({ width: 1000, height: 1010 })).toBe('1/1');
    expect(closestRatio({ width: 1200, height: 900 })).toBe('4/3');
    expect(closestRatio({ width: 1200, height: 800 })).toBe('3/2');
    expect(closestRatio({ width: 1920, height: 900 })).toBe('16/9');
    // Dimensions absentes d'une ancienne ligne : un cadre courant, jamais une division par zéro.
    expect(closestRatio({ width: 0, height: 0 })).toBe('4/3');
  });

  it('dans le fil, une vignette ne s’ouvre pas ; sur la publication, elle s’ouvre en entier', () => {
    const one = post({ media: [media('m1', { alt: 'Une chatte sur un coussin' })] });
    const { unmount } = show(<PhotoGrid post={one} token="t" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();
    show(<PhotoGrid post={one} token="t" zoomable />);
    expect(screen.getByRole('button', { name: 'Voir en entier\u00a0: Une chatte sur un coussin' })).toBeInTheDocument();
  });

  it('visionneuse : flèches, bornes, glissement du doigt, Échap, retour du focus à la vignette', async () => {
    const three = post({ media: [media('m1', { alt: 'Le coq' }), media('m2', { alt: 'Le lapin' }), media('m3', { alt: 'Le cheval' })] });
    show(<PhotoGrid post={three} token="t" zoomable />);
    const thumbnail = screen.getByRole('button', { name: 'Voir en entier\u00a0: Le lapin' });
    thumbnail.focus();
    fireEvent.click(thumbnail);

    const viewer = await screen.findByRole('dialog', { name: 'Photo 2 sur 3' });
    const image = () => within(viewer).getByRole('img');
    expect(image()).toHaveAccessibleName('Le lapin');
    expect(image().className).toContain('object-contain');

    fireEvent.keyDown(viewer, { key: 'ArrowRight' });
    expect(image()).toHaveAccessibleName('Le cheval');
    expect(within(viewer).getByRole('button', { name: 'Photo suivante' })).toBeDisabled();
    fireEvent.keyDown(viewer, { key: 'ArrowRight' });
    expect(image()).toHaveAccessibleName('Le cheval');

    const surface = image().parentElement!;
    const swipe = (to: number) => {
      fireEvent.touchStart(surface, { touches: [{ clientX: 40 }], changedTouches: [{ clientX: 40 }] });
      fireEvent.touchEnd(surface, { touches: [], changedTouches: [{ clientX: to }] });
    };
    swipe(200);
    expect(image()).toHaveAccessibleName('Le lapin');
    // Un simple appui ne change pas de photo.
    swipe(44);
    expect(image()).toHaveAccessibleName('Le lapin');

    fireEvent.keyDown(viewer, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(thumbnail).toHaveFocus();
  });

  it('agrandir : bouton, double appui et pincement ; agrandie, la photo se parcourt au lieu de changer', async () => {
    const two = post({ media: [media('m1', { alt: 'Le coq' }), media('m2', { alt: 'Le lapin' })] });
    show(<PhotoGrid post={two} token="t" zoomable />);
    fireEvent.click(screen.getByRole('button', { name: 'Voir en entier\u00a0: Le coq' }));
    const viewer = await screen.findByRole('dialog');
    const image = () => within(viewer).getByRole('img');
    const zoom = within(viewer).getByRole('button', { name: 'Agrandir la photo' });
    const surface = () => image().parentElement!;
    const finger = (x: number, y = 100) => ({ clientX: x, clientY: y });
    expect(zoom).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(zoom);
    expect(zoom).toHaveAttribute('aria-pressed', 'true');
    // La zone qui défile se parcourt au clavier ; flèches et glissement ne changent plus de photo.
    expect(surface()).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(viewer, { key: 'ArrowRight' });
    fireEvent.touchStart(surface(), { touches: [finger(300)], changedTouches: [finger(300)] });
    fireEvent.touchEnd(surface(), { touches: [], changedTouches: [finger(100)] });
    expect(image()).toHaveAccessibleName('Le coq');

    const tap = () => {
      fireEvent.touchStart(surface(), { touches: [finger(80)], changedTouches: [finger(80)] });
      fireEvent.touchEnd(surface(), { touches: [], changedTouches: [finger(80)] });
    };
    tap();
    tap();
    expect(zoom).toHaveAttribute('aria-pressed', 'false');
    // Le double clic que le navigateur déduit du double appui ne défait pas la bascule.
    fireEvent.doubleClick(surface());
    expect(zoom).toHaveAttribute('aria-pressed', 'false');

    fireEvent.touchStart(surface(), { touches: [finger(100), finger(200)], changedTouches: [finger(200)] });
    fireEvent.touchMove(surface(), { touches: [finger(50), finger(250)], changedTouches: [finger(250)] });
    fireEvent.touchEnd(surface(), { touches: [], changedTouches: [finger(250)] });
    expect(zoom).toHaveAttribute('aria-pressed', 'true');

    // Photo suivante : entière de nouveau.
    fireEvent.click(within(viewer).getByRole('button', { name: 'Photo suivante' }));
    expect(image()).toHaveAccessibleName('Le lapin');
    expect(zoom).toHaveAttribute('aria-pressed', 'false');
  });

  it('photo d’un contenu masqué : demandée avec la session, jamais par son adresse publique', async () => {
    const createObjectURL = jest.fn(() => 'blob:local');
    Object.assign(URL, { createObjectURL, revokeObjectURL: jest.fn() });
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['x']) });
    const hidden = post({ status: 'HIDDEN_MODERATOR', media: [media('m9', { alt: 'Le refuge' })] });
    const { container } = show(<PhotoGrid post={hidden} token="jeton" />);
    expect(container.querySelector('img[src*="m9.webp"]')).toBeNull();
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled());
    const [url, init] = (global.fetch as jest.Mock).mock.calls.at(-1)!;
    expect(url).toContain('/community/media/m9.webp');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer jeton');
  });
});

describe('carte de publication', () => {
  const kaa = { name: 'Kaa', species: 'Boa constricteur', names: { de: 'Abgottschlange' }, scientificName: 'Boa constrictor' };

  it('l’espèce suit la langue du lecteur ; sans traduction, le nom français est annoncé comme tel', () => {
    const { unmount } = show(<PostCard post={post({ animal: kaa })} token="t" />);
    expect(screen.getByText(/Boa constricteur/)).toBeInTheDocument();
    unmount();
    render(
      <Social messages={de} locale="de">
        <PostCard post={post({ animal: kaa })} token="t" />
      </Social>,
    );
    expect(screen.queryByText(/Boa constricteur/)).not.toBeInTheDocument();
    expect(screen.getByText(/Abgottschlange/)).toBeInTheDocument();
    expect(screen.getByText(/Boa constrictor/)).toBeInTheDocument();
    cleanup();
    render(
      <Social messages={de} locale="de">
        <PostCard post={post({ animal: { ...kaa, names: {} } })} token="t" />
      </Social>,
    );
    expect(screen.getByText('Boa constricteur')).toHaveAttribute('lang', 'fr');
  });

  it('« modifié » n’apparaît que sur une publication modifiée ; partager transmet la publication', () => {
    const onShare = jest.fn();
    const { unmount } = show(<PostCard post={post()} token="t" onShare={onShare} />);
    expect(screen.queryByText(/modifié/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Partager cette publication' }));
    expect(onShare).toHaveBeenCalled();
    unmount();
    show(<PostCard post={post({ editedAt: '2026-10-03T11:00:00.000Z' })} token="t" />);
    expect(screen.getByText(/modifié/)).toBeInTheDocument();
  });
});

describe('navigation du volet', () => {
  const counts = { reports: 1, members: 2, appeals: 1 };

  beforeEach(() => {
    resetCommunityStatusForTests();
    jest.spyOn(communityApi, 'unreadActivity').mockResolvedValue({ count: 3 });
    jest.spyOn(moderationApi, 'counts').mockResolvedValue(counts);
  });

  it('membre : fil, activité avec son nombre non lu, profil ; pas de modération', async () => {
    jest.spyOn(api, 'getProfile').mockResolvedValue({ role: 'USER' } as never);
    show(<CommunityNav current="activity" />);
    const link = await screen.findByRole('link', { name: 'Activité 3 nouveautés à lire' });
    expect(link).toHaveAttribute('href', '/communaute/activite');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Fil' })).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('link', { name: /Modération/ })).not.toBeInTheDocument();
    expect(moderationApi.counts).not.toHaveBeenCalled();

    // Tout est lu : la pastille disparaît sans autre requête.
    act(() => setUnreadActivity('t', 0));
    expect(screen.getByRole('link', { name: 'Activité' })).toBeInTheDocument();
    expect(communityApi.unreadActivity).toHaveBeenCalledTimes(1);
  });

  it('opérateur : la modération annonce ce qui attend une décision', async () => {
    jest.spyOn(api, 'getProfile').mockResolvedValue({ role: 'OPERATOR' } as never);
    show(<CommunityNav current="feed" />);
    expect(await screen.findByRole('link', { name: 'Modération 4 dossiers à examiner' })).toHaveAttribute('href', '/communaute/moderation');
  });

  it('invité : rien à relier, aucune requête', () => {
    show(<CommunityNav current="feed" />, { ...session, isGuest: true });
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(communityApi.unreadActivity).not.toHaveBeenCalled();
  });

  it('changement de compte : les nombres du précédent sont oubliés, et sa réponse tardive ignorée', async () => {
    jest.spyOn(api, 'getProfile').mockResolvedValue({ role: 'USER' } as never);
    let late: (value: { count: number }) => void = () => undefined;
    (communityApi.unreadActivity as jest.Mock).mockReturnValueOnce(new Promise((resolve) => (late = resolve))).mockResolvedValue({ count: 1 });
    const first = refreshCommunityStatus('ancien');
    await refreshCommunityStatus('t');
    late({ count: 9 });
    await first;
    show(<CommunityNav current="feed" />);
    expect(screen.getByRole('link', { name: 'Activité 1 nouveauté à lire' })).toBeInTheDocument();
  });
});

describe('modifier une publication', () => {
  const original = post({ media: [media('m1', { alt: 'Une chatte' })] });
  const open = (onSaved = jest.fn(), onClose = jest.fn()) => {
    show(<EditPostModal post={original} open token="t" onSaved={onSaved} onClose={onClose} />);
    return { onSaved, onClose };
  };

  it('n’envoie que ce qui a changé', async () => {
    const edit = jest.spyOn(communityApi, 'editPost').mockResolvedValue({ ...original, body: 'Sieste au soleil' });
    const { onSaved } = open();
    fireEvent.change(screen.getByLabelText('Légende'), { target: { value: ' Sieste au soleil ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ body: 'Sieste au soleil' })));
    expect(edit).toHaveBeenCalledWith('t', 'post-1', { body: 'Sieste au soleil' });
  });

  it('description d’une photo seule : le texte n’est pas renvoyé', async () => {
    const edit = jest.spyOn(communityApi, 'editPost').mockResolvedValue(original);
    open();
    fireEvent.change(screen.getByLabelText('Décrire la photo'), { target: { value: 'Une chatte tigrée' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(edit).toHaveBeenCalledWith('t', 'post-1', { mediaAlts: ['Une chatte tigrée'] }));
  });

  it('rien de changé : on ferme sans appel, donc sans mention « modifié »', () => {
    const edit = jest.spyOn(communityApi, 'editPost');
    const { onClose } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onClose).toHaveBeenCalled();
    expect(edit).not.toHaveBeenCalled();
  });

  it('contenu signalé entre-temps : le refus est expliqué, le texte saisi reste', async () => {
    jest.spyOn(communityApi, 'editPost').mockRejectedValue(new ApiError(409, 'locked', 'COMMUNITY_EDIT_LOCKED'));
    open();
    fireEvent.change(screen.getByLabelText('Légende'), { target: { value: 'Autre texte' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Modification impossible pour l'instant");
    expect(screen.getByLabelText('Légende')).toHaveValue('Autre texte');
  });
});

describe('modifier une réponse', () => {
  const actions = (overrides: Partial<CommentActions> = {}): CommentActions => ({
    canReply: true,
    canEdit: true,
    canMarkHelpful: false,
    onReport: jest.fn(),
    onDelete: jest.fn(),
    onEdited: jest.fn(),
    onToggleHelpful: jest.fn(),
    onReplyCreated: jest.fn(),
    helpfulBusy: null,
    ...overrides,
  });

  it('corrige sa réponse sur place', async () => {
    jest.spyOn(communityApi, 'editComment').mockResolvedValue(comment({ body: 'Quelle belle bouille.' }));
    const given = actions();
    show(<CommentItem comment={comment()} token="t" actions={given} />);
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    fireEvent.change(screen.getByLabelText('Modifier votre réponse'), { target: { value: 'Quelle belle bouille.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(given.onEdited).toHaveBeenCalledWith(expect.objectContaining({ body: 'Quelle belle bouille.' })));
    expect(communityApi.editComment).toHaveBeenCalledWith('t', 'com-1', 'Quelle belle bouille.');
    expect(screen.queryByLabelText('Modifier votre réponse')).not.toBeInTheDocument();
    expect(document.getElementById('reponse-com-1')).toHaveFocus();
  });

  it('formulaire fermé sans rien envoyer : le clavier reste sur la réponse', () => {
    show(<CommentItem comment={comment()} token="t" actions={actions()} />);
    for (const name of ['Modifier', 'Répondre']) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(screen.getByRole('textbox')).toHaveFocus();
      fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
      expect(document.getElementById('reponse-com-1')).toHaveFocus();
    }
  });

  it('ni la réponse d’un autre, ni une réponse masquée, ni sans droit de publier', () => {
    const { rerender } = show(<CommentItem comment={comment({ isMine: false })} token="t" actions={actions()} />);
    const again = (node: ReactElement) => rerender(<Social messages={fr}>{node}</Social>);
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Signaler' })).toBeInTheDocument();
    again(<CommentItem comment={comment({ status: 'HIDDEN_AUTO' })} token="t" actions={actions()} />);
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeInTheDocument();
    again(<CommentItem comment={comment()} token="t" actions={actions({ canEdit: false })} />);
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
  });
});

describe('signaler un membre', () => {
  it('envoie le motif sur le pseudo, puis dit ce qui se passe', async () => {
    const report = jest.spyOn(communityApi, 'reportUser').mockResolvedValue({ alreadyReported: false } as never);
    show(<ReportModal target={{ kind: 'user', handle: 'tom' }} token="t" onClose={jest.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'Signaler @tom' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Envoyer le signalement' }));
    expect(screen.getByText('Choisissez le motif le plus proche.')).toBeInTheDocument();
    expect(report).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('radio', { name: /Usurpation d'identité/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Envoyer le signalement' }));
    expect(await screen.findByText("Signalement envoyé, c'est noté.")).toBeInTheDocument();
    expect(report).toHaveBeenCalledWith('t', 'tom', { reason: 'IMPERSONATION' });
    expect(screen.getByText(/Vous pouvez aussi bloquer ce membre/)).toBeInTheDocument();
  });
});
