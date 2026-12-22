'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { Alert, AnimalSilhouette, Button, Card, EmptyState, Skeleton, SkeletonGroup, SkeletonText, Toast, buttonClasses } from '@/components/ui';
import CommunityGate, { CommunityNotice, CommunityPage, EligibilityNotice, useCommunity } from '@/components/community/CommunityGate';
import { FeedBackLink } from '@/components/community/CommunityNav';
import { feedPath, forgetFeed, patchFeedPost } from '@/components/community/communityMemory';
import PostCard from '@/components/community/PostCard';
import { CommentForm, CommentItem, type CommentActions } from '@/components/community/Comments';
import EditPostModal from '@/components/community/EditPostModal';
import { setUnreadActivity, useCommunityStatus } from '@/components/community/communityStatus';
import ReportModal, { type ReportTarget } from '@/components/community/ReportModal';
import { ConfirmModal } from '@/components/community/primitives';
import {
  communityApi,
  communityErrorKey,
  lookupErrorKey,
  type CommunityComment,
  type CommunityErrorKey,
  type PostDetail,
} from '@/lib/community';
import { communityDecisionPath } from '@/lib/platform';
import { shareWebPage } from '@/lib/share-page';

type Confirm = { kind: 'post' } | { kind: 'comment'; comment: CommunityComment } | { kind: 'block'; handle: string };

function mapComments(items: CommunityComment[], fn: (c: CommunityComment) => CommunityComment | null): CommunityComment[] {
  return items
    .map((c) => fn(c))
    .filter((c): c is CommunityComment => c !== null)
    .map((c) => ({ ...c, replies: c.replies ? mapComments(c.replies, fn) : c.replies }));
}

const REPLY_ANCHOR = /^#reponse-([\w-]{1,64})$/;
/** Une réponse visée par un lien peut être loin dans la conversation : au plus cinq pages lues pour l'atteindre. */
const ANCHOR_PAGES = 5;

function anchoredReply(): string | null {
  return typeof window === 'undefined' ? null : (REPLY_ANCHOR.exec(window.location.hash)?.[1] ?? null);
}

function DetailSkeleton() {
  const t = useTranslations('community');
  return (
    <SkeletonGroup label={t('post.loading')} className="grid gap-4">
      <Skeleton shape="block" height={360} />
      <SkeletonText lines={3} />
      <Skeleton shape="block" height={140} />
    </SkeletonGroup>
  );
}

function PostView({ id }: { id: string }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const router = useRouter();
  const { token, userId, isGuest, me } = useCommunity();
  const { unread } = useCommunityStatus();
  const [post, setPost] = useState<PostDetail | null>(null);
  const [state, setState] = useState<{ id: string; error: CommunityErrorKey | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [helpfulBusy, setHelpfulBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!id) {
      // Route à query de l'app sans identifiant : rien à charger.
      Promise.resolve().then(() => !cancelled && setState({ id, error: 'notFound' }));
      return () => {
        cancelled = true;
      };
    }
    communityApi
      .post(token, id)
      .then((data) => {
        if (cancelled) return;
        setPost(data);
        setComments(data.comments.items);
        setNextCursor(data.comments.nextCursor);
        setState({ id, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ id, error: lookupErrorKey(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [token, id, attempt]);

  // Ouvrir la publication vaut lecture de l'activité qui la concerne.
  const loaded = state?.id === id && state.error === null;
  const hasUnread = unread > 0;
  useEffect(() => {
    if (!loaded || isGuest || !hasUnread) return;
    communityApi
      .markActivityRead(token, { postId: id })
      .then(({ count }) => setUnreadActivity(token, count))
      .catch(() => undefined);
  }, [loaded, isGuest, hasUnread, token, id]);

  // Le fil où l'on revient montre la publication telle qu'on vient de la lire, de l'aimer ou de la corriger.
  useEffect(() => {
    if (!post) return;
    const { body, media, editedAt, likedByMe, likeCount, commentCount, helpfulCommentId } = post;
    patchFeedPost(post.id, { body, media, editedAt, likedByMe, likeCount, commentCount, helpfulCommentId });
  }, [post]);

  const helpfulId = post?.helpfulCommentId ?? null;

  const loadMoreComments = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await communityApi.comments(token, id, nextCursor);
      setComments((prev) => [...prev, ...page.items.filter((c) => !prev.some((p) => p.id === c.id))]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setToast({ type: 'error', message: t(`errors.${communityErrorKey(err)}.title`) });
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, loadingMore, token, id, t]);

  // Lien vers une réponse (`#reponse-<id>`) : elle n'est au document qu'une fois sa page chargée.
  const anchor = useRef<{ reply: string; pagesLeft: number } | null>(null);
  useEffect(() => {
    const reply = anchoredReply();
    anchor.current = reply ? { reply, pagesLeft: ANCHOR_PAGES } : null;
  }, [id]);
  useEffect(() => {
    const wanted = anchor.current;
    if (!loaded || !wanted || loadingMore) return;
    const element = document.getElementById(`reponse-${wanted.reply}`);
    if (element) {
      anchor.current = null;
      element.scrollIntoView({ block: 'center' });
      element.focus({ preventScroll: true });
    } else if (nextCursor && wanted.pagesLeft > 0) {
      wanted.pagesLeft -= 1;
      void loadMoreComments();
    } else {
      anchor.current = null;
    }
  }, [loaded, comments, nextCursor, loadingMore, loadMoreComments]);

  if (!state || state.id !== id) return <DetailSkeleton />;
  if (state.error === 'notFound') {
    return (
      <EmptyState
        size="page"
        headingLevel={1}
        illustration={<AnimalSilhouette kind="other" size={72} />}
        title={t('post.notFoundTitle')}
        benefit={t('post.notFoundBody')}
        action={
          <Link href="/communaute" className={buttonClasses({ variant: 'secondary' })}>
            {t('post.backToFeed')}
          </Link>
        }
      />
    );
  }
  if (state.error || !post) {
    return <CommunityNotice errorKey={state.error ?? 'generic'} severity="urgent" onRetry={() => setAttempt((n) => n + 1)} token={token} />;
  }

  const isQuestion = post.type === 'QUESTION';
  const visible = post.status === 'VISIBLE';
  const canWrite = !isGuest && me.canPublish && visible;
  const canEdit = post.isMine && canWrite;

  const share = async () => {
    const outcome = await shareWebPage({ locale, path: `/communaute/publication/${encodeURIComponent(post.id)}`, title: t('post.shareTitle') });
    if (outcome === 'copied') setToast({ type: 'success', message: t('post.linkCopied') });
    if (outcome === 'failed') setToast({ type: 'error', message: t('post.shareFailed') });
  };

  const actions: CommentActions = {
    canReply: canWrite,
    canEdit: canWrite,
    canMarkHelpful: post.isMine && isQuestion && !isGuest,
    helpfulBusy,
    onReport: (comment) => setReport({ kind: 'comment', id: comment.id }),
    onDelete: (comment) => setConfirm({ kind: 'comment', comment }),
    onEdited: (edited) => {
      // La réponse de l'API ne redonne pas les réponses déjà affichées sous elle.
      setComments((prev) => mapComments(prev, (c) => (c.id === edited.id ? { ...c, body: edited.body, editedAt: edited.editedAt } : c)));
      setToast({ type: 'success', message: t('comments.edited') });
    },
    onReplyCreated: (parentId, reply) => {
      setComments((prev) => prev.map((c) => (c.id === parentId ? { ...c, replies: [...(c.replies ?? []), reply] } : c)));
      setPost((p) => (p ? { ...p, commentCount: p.commentCount + 1 } : p));
    },
    onToggleHelpful: async (comment) => {
      setHelpfulBusy(comment.id);
      try {
        const res = comment.isHelpful ? await communityApi.unmarkHelpful(token, comment.id) : await communityApi.markHelpful(token, comment.id);
        setComments((prev) => mapComments(prev, (c) => ({ ...c, isHelpful: c.id === res.helpfulCommentId })));
        setPost((p) => (p ? { ...p, helpfulCommentId: res.helpfulCommentId } : p));
      } catch (err) {
        setToast({ type: 'error', message: t(`errors.${communityErrorKey(err)}.title`) });
      } finally {
        setHelpfulBusy(null);
      }
    },
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      if (confirm.kind === 'post') {
        await communityApi.deletePost(token, post.id);
        patchFeedPost(post.id, null);
        router.replace(feedPath(userId));
        return;
      }
      if (confirm.kind === 'comment') {
        await communityApi.deleteComment(token, confirm.comment.id);
        const removed = confirm.comment;
        setComments((prev) => mapComments(prev, (c) => (c.id === removed.id ? null : c)));
        setPost((p) => (p ? { ...p, commentCount: Math.max(0, p.commentCount - 1 - (removed.replies?.length ?? 0)) } : p));
        setToast({ type: 'success', message: t('comments.deleted') });
      } else {
        await communityApi.block(token, confirm.handle);
        forgetFeed();
        router.replace('/communaute');
        return;
      }
      setConfirm(null);
    } catch (err) {
      setConfirmError(t(`errors.${communityErrorKey(err)}.title`));
    } finally {
      setConfirmBusy(false);
    }
  };

  const confirmCopy =
    confirm?.kind === 'post'
      ? { title: t('post.deleteTitle'), message: t('post.deleteBody'), label: t('post.delete'), tone: 'danger' as const }
      : confirm?.kind === 'comment'
        ? { title: t('comments.deleteTitle'), message: t('comments.deleteBody'), label: t('comments.delete'), tone: 'danger' as const }
        : confirm?.kind === 'block'
          ? { title: t('blocks.confirmTitle', { handle: confirm.handle }), message: t('blocks.confirmBody'), label: t('blocks.block'), tone: 'danger' as const }
          : null;

  return (
    <>
      {visible ? null : post.operatorView ? (
        <Alert
          severity="info"
          title={t('post.operatorTitle')}
          action={
            <Link href="/communaute/moderation?onglet=masques" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              {t('post.operatorAction')}
            </Link>
          }
        >
          {t('post.operatorBody')}
        </Alert>
      ) : (
        <Alert
          severity="warning"
          title={t('post.hiddenTitle')}
          action={
            <Link href={post.decisionId ? communityDecisionPath(post.decisionId) : '/communaute/decisions'} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              {t('actions.seeDecision')}
            </Link>
          }
        >
          {t('post.hiddenBody')}
        </Alert>
      )}

      <PostCard
        post={post}
        token={token}
        variant="detail"
        headingLevel={1}
        readOnly={isGuest}
        onReport={(p) => setReport({ kind: 'post', id: p.id })}
        onShare={visible ? () => void share() : undefined}
        onEdit={canEdit ? () => setEditing(true) : undefined}
        onDelete={post.isMine ? () => setConfirm({ kind: 'post' }) : undefined}
        onBlock={!post.isMine && post.author.handle ? () => setConfirm({ kind: 'block', handle: post.author.handle as string }) : undefined}
        onLike={(state) => setPost((p) => (p ? { ...p, ...state } : p))}
        onError={(key) => setToast({ type: 'error', message: t(`errors.${key}.title`) })}
      />

      {visible || comments.length > 0 ? (
        <Card
          as="section"
          title={isQuestion ? t('comments.answersTitle', { count: post.commentCount }) : t('comments.title', { count: post.commentCount })}
          titleId="reponses"
          headingLevel={2}
        >
          {isQuestion && post.isMine && !helpfulId && comments.length > 0 ? (
            <p className="m-0 mb-4 text-ui text-ink-2">{t('comments.helpfulHint')}</p>
          ) : null}
          {comments.length === 0 ? (
            <p className="m-0 text-body text-ink-2">{isQuestion ? t('comments.emptyQuestion') : t('comments.empty')}</p>
          ) : (
            <ul className="m-0 list-none divide-y divide-line p-0">
              {comments.map((comment) => (
                <CommentItem key={comment.id} comment={comment} token={token} actions={actions} />
              ))}
            </ul>
          )}
          {nextCursor ? (
            <div className="pt-2">
              <Button variant="secondary" size="sm" onClick={loadMoreComments} loading={loadingMore}>
                {t('comments.more')}
              </Button>
            </div>
          ) : null}

          {visible ? (
            <div className="mt-4 border-t border-line pt-4">
              {canWrite ? (
                <CommentForm
                  token={token}
                  postId={post.id}
                  label={isQuestion ? t('comments.answerLabel') : t('comments.label')}
                  submitLabel={t('comments.send')}
                  onSaved={(comment) => {
                    setComments((prev) => [...prev, comment]);
                    setPost((p) => (p ? { ...p, commentCount: p.commentCount + 1 } : p));
                  }}
                />
              ) : (
                <EligibilityNotice />
              )}
            </div>
          ) : null}
        </Card>
      ) : null}

      <EditPostModal
        key={`${post.id}-${editing}`}
        post={post}
        open={editing}
        token={token}
        onClose={() => setEditing(false)}
        onSaved={(saved) => {
          setPost((p) => (p ? { ...p, ...saved } : p));
          setEditing(false);
          setToast({ type: 'success', message: t('post.edited') });
        }}
      />
      <ReportModal target={report} token={token} onClose={() => setReport(null)} />
      {confirmCopy ? (
        <ConfirmModal
          open
          title={confirmCopy.title}
          message={confirmCopy.message}
          confirmLabel={confirmCopy.label}
          tone={confirmCopy.tone}
          busy={confirmBusy}
          error={confirmError}
          onConfirm={runConfirm}
          onCancel={() => {
            setConfirm(null);
            setConfirmError(null);
          }}
        />
      ) : null}
      {toast ? <Toast type={toast.type} message={toast.message} duration={4000} onClose={() => setToast(null)} /> : null}
    </>
  );
}

/** Détail d'une publication : photos, texte, partage, réponses (un niveau), réponse utile, signalement. */
export default function CommunityPostPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('community');
  return (
    <CommunityGate>
      <CommunityPage narrow>
        <FeedBackLink>{t('post.backToFeed')}</FeedBackLink>
        <PostView id={id} />
      </CommunityPage>
    </CommunityGate>
  );
}

