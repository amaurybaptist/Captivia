'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Toast } from '@/components/ui';
import type { CommunityErrorKey, CommunityPost } from '@/lib/community';
import { shareWebPage } from '@/lib/share-page';
import { useCommunity } from './CommunityGate';
import { patchFeedPost } from './communityMemory';
import PostCard from './PostCard';
import ReportModal, { type ReportTarget } from './ReportModal';
import { LoadMore, type useCursorList } from './useCursorList';

type Notice = { type: 'success' | 'error'; message: string };

/** Partage d'une page de la communauté, avec le message à montrer (lien copié, ou échec). */
export function useCommunityShare(notify: (notice: Notice) => void) {
  const t = useTranslations('community');
  const locale = useLocale();
  return async (path: string, title: string) => {
    const outcome = await shareWebPage({ locale, path, title });
    if (outcome === 'copied') notify({ type: 'success', message: t('post.linkCopied') });
    if (outcome === 'failed') notify({ type: 'error', message: t('post.shareFailed') });
  };
}

/** Adresse partagée d'une publication : celle du site, quel que soit l'appareil. */
export const postSharePath = (id: string) => `/communaute/publication/${encodeURIComponent(id)}`;

/**
 * Publications d'une liste paginée (fil, profil, thème, enregistrements) : « j'aime »,
 * enregistrement, partage et signalement marchent partout de la même façon.
 */
export default function PostList({
  list,
  label,
  endMark = false,
  headingLevel = 2,
}: {
  list: ReturnType<typeof useCursorList<CommunityPost>>;
  /** Nom de la liste pour les lecteurs d'écran. */
  label: string;
  endMark?: boolean;
  headingLevel?: 2 | 3;
}) {
  const t = useTranslations('community');
  const { token, isGuest } = useCommunity();
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [toast, setToast] = useState<Notice | null>(null);
  const share = useCommunityShare(setToast);

  const patch = (id: string, state: Partial<CommunityPost>) => {
    list.update((items) => items.map((p) => (p.id === id ? { ...p, ...state } : p)));
    patchFeedPost(id, state);
  };
  const fail = (key: CommunityErrorKey) => setToast({ type: 'error', message: t(`errors.${key}.title`) });

  return (
    <>
      <ul className="m-0 grid list-none gap-4 p-0" aria-label={label}>
        {list.items.map((post) => (
          <li key={post.id}>
            <PostCard
              post={post}
              token={token}
              headingLevel={headingLevel}
              readOnly={isGuest}
              onReport={(p) => setReport({ kind: 'post', id: p.id })}
              onShare={() => void share(postSharePath(post.id), t('post.shareTitle'))}
              onLike={(state) => patch(post.id, state)}
              onSave={(savedByMe) => patch(post.id, { savedByMe })}
              onError={fail}
            />
          </li>
        ))}
      </ul>
      <LoadMore count={list.items.length} hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onLoadMore={list.loadMore} endMark={endMark} />
      <ReportModal target={report} token={token} onClose={() => setReport(null)} />
      {toast ? <Toast type={toast.type} message={toast.message} duration={4000} onClose={() => setToast(null)} /> : null}
    </>
  );
}
