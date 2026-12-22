import type { PushReminderPayload } from '../notifications/push-sender';
import { communityLocale, type CommunityLocale } from './community-mail';

/**
 * Notifications push de la communauté, facultatives (`notifyPush`). Seules les réponses et la
 * « réponse utile » font sonner le téléphone : les « j'aime » restent dans la page Activité, une
 * décision de modération part déjà par e-mail.
 */
export type PushableKind = 'comment' | 'reply' | 'helpful';

export const PUSHABLE_KINDS: readonly string[] = [
  'comment',
  'reply',
  'helpful',
];

/** Une réponse garde son intérêt quelques heures si le téléphone est éteint. */
const TTL_SECONDS = 12 * 60 * 60;

type Texts = Record<PushableKind, (handle: string) => string> & {
  helpfulBody: string;
};

const TEXTS: Record<CommunityLocale, Texts> = {
  fr: {
    comment: (h) => `@${h} a répondu à votre publication`,
    reply: (h) => `@${h} vous a répondu`,
    helpful: (h) => `Votre réponse a aidé @${h}`,
    helpfulBody: 'Elle est marquée comme réponse utile.',
  },
  en: {
    comment: (h) => `@${h} replied to your post`,
    reply: (h) => `@${h} replied to you`,
    helpful: (h) => `Your reply helped @${h}`,
    helpfulBody: 'It is marked as the helpful answer.',
  },
  de: {
    comment: (h) => `@${h} hat auf Ihren Beitrag geantwortet`,
    reply: (h) => `@${h} hat Ihnen geantwortet`,
    helpful: (h) => `Ihre Antwort hat @${h} geholfen`,
    helpfulBody: 'Sie ist als hilfreiche Antwort markiert.',
  },
  es: {
    comment: (h) => `@${h} ha respondido a tu publicación`,
    reply: (h) => `@${h} te ha respondido`,
    helpful: (h) => `Tu respuesta ha ayudado a @${h}`,
    helpfulBody: 'Está marcada como respuesta útil.',
  },
  it: {
    comment: (h) => `@${h} ha risposto al tuo post`,
    reply: (h) => `@${h} ti ha risposto`,
    helpful: (h) => `La tua risposta ha aiutato @${h}`,
    helpfulBody: 'È segnata come risposta utile.',
  },
  pt: {
    comment: (h) => `@${h} respondeu à sua publicação`,
    reply: (h) => `@${h} respondeu-lhe`,
    helpful: (h) => `A sua resposta ajudou @${h}`,
    helpfulBody: 'Está marcada como resposta útil.',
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
    body: d.kind === 'helpful' ? t.helpfulBody : (d.excerpt ?? ''),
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
