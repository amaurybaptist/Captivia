import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import type { ActivityItem, CommunityComment, CommunityMedia, CommunityMe, CommunityPost, MyProfile } from '@/lib/community';
import { CommunityContext, type CommunitySession } from '../CommunityGate';

/** Données de test de la communauté, partagées par les tests qui lisent les vrais textes. */
export const NOW = '2026-10-03T10:00:00.000Z';

export const profile: MyProfile = {
  handle: 'lea',
  avatarUrl: null,
  rulesVersion: '2026-10',
  rulesAcceptedAt: NOW,
  suspendedUntil: null,
  createdAt: NOW,
  notifyReplies: true,
  notifyReactions: true,
  notifyPush: false,
};

export const me: CommunityMe = { profile, currentRulesVersion: '2026-10', canPublish: true, reasons: [], ageConfirmationRequired: false };

export const session: CommunitySession = { token: 't', userId: 'u1', isGuest: false, reloadMe: async () => undefined, me };

export function media(id: string, overrides: Partial<CommunityMedia> = {}): CommunityMedia {
  return { id, url: `http://localhost:3001/community/media/${id}.webp`, width: 1080, height: 1440, alt: null, ...overrides };
}

export function post(overrides: Partial<CommunityPost> = {}): CommunityPost {
  return {
    id: 'post-1',
    type: 'PHOTO',
    body: 'Première sieste au soleil',
    speciesCategory: 'MAMMAL',
    status: 'VISIBLE',
    createdAt: NOW,
    author: { handle: 'lea', avatarUrl: null },
    animal: null,
    media: [],
    likeCount: 0,
    commentCount: 0,
    likedByMe: false,
    isMine: true,
    helpfulCommentId: null,
    ...overrides,
  };
}

export function comment(overrides: Partial<CommunityComment> = {}): CommunityComment {
  return {
    id: 'com-1',
    postId: 'post-1',
    parentId: null,
    body: 'Quelle bouille.',
    status: 'VISIBLE',
    createdAt: NOW,
    author: { handle: 'lea', avatarUrl: null },
    isMine: true,
    isHelpful: false,
    replies: [],
    ...overrides,
  };
}

export function activity(overrides: Partial<ActivityItem> = {}): ActivityItem {
  return {
    id: 'act-1',
    kind: 'comment',
    count: 1,
    read: false,
    at: NOW,
    actor: { handle: 'tom', avatarUrl: null },
    post: { id: 'post-1', type: 'PHOTO', excerpt: 'Première sieste au soleil', imageUrl: null },
    commentId: 'com-1',
    excerpt: 'Quelle bouille.',
    decision: null,
    ...overrides,
  };
}

/** Vrais textes d'une langue, dans la session d'un membre. */
export function Social({ children, messages, locale = 'fr', value = session }: { children: ReactNode; messages: Record<string, unknown>; locale?: string; value?: CommunitySession }) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages as never} timeZone="Europe/Paris">
      <CommunityContext.Provider value={value}>{children}</CommunityContext.Provider>
    </NextIntlClientProvider>
  );
}
