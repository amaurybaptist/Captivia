import type { PushReminderPayload } from '../notifications/push-sender';
import { communityLocale, type CommunityLocale } from './community-mail';

/**
 * Notifications push de la communauté, facultatives (`notifyPush`). Seules les réponses font sonner
 * le téléphone : « j'aime » et « réponse utile » restent dans la page Activité, comme l'écrit le
 * réglage du profil, et une décision de modération part déjà par e-mail.
 */
export type PushableKind = 'comment' | 'reply';

export const PUSHABLE_KINDS: readonly string[] = ['comment', 'reply'];

/** Une réponse garde son intérêt quelques heures si le téléphone est éteint. */
const TTL_SECONDS = 12 * 60 * 60;

type Texts = Record<PushableKind, (handle: string) => string>;

const TEXTS: Record<CommunityLocale, Texts> = {
  fr: {
    comment: (h) => `@${h} a répondu à votre publication`,
    reply: (h) => `@${h} vous a répondu`,
  },
  en: {
    comment: (h) => `@${h} replied to your post`,
    reply: (h) => `@${h} replied to you`,
  },
  de: {
    comment: (h) => `@${h} hat auf Ihren Beitrag geantwortet`,
    reply: (h) => `@${h} hat Ihnen geantwortet`,
  },
  es: {
    comment: (h) => `@${h} ha respondido a tu publicación`,
    reply: (h) => `@${h} te ha respondido`,
  },
  it: {
    comment: (h) => `@${h} ha risposto al tuo post`,
    reply: (h) => `@${h} ti ha risposto`,
  },
  pt: {
    comment: (h) => `@${h} respondeu à sua publicação`,
    reply: (h) => `@${h} respondeu-lhe`,
  },
};

export interface CommunityPushData {
  kind: PushableKind;
  /** Regroupe les notifications d'une même conversation sur l'appareil. */
  groupKey: string;
  handle: string;
  postId: string;
  excerpt: string | null;
  locale: string | null;
}

export function renderCommunityPush(d: CommunityPushData): PushReminderPayload {
  const t = TEXTS[communityLocale(d.locale)];
  return {
    title: t[d.kind](d.handle),
    body: d.excerpt ?? '',
    ttlSeconds: TTL_SECONDS,
    urgency: 'normal',
    data: {
      eventId: d.groupKey,
      locale: d.locale ?? 'fr',
      // Le service worker et l'application composent eux-mêmes le lien vers la publication.
      communityPostId: d.postId,
    },
  };
}
