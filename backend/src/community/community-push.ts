import type { PushReminderPayload } from '../notifications/push-sender';
import { MailLocale, resolveMailLocale } from '../mail/mail-locale';

/**
 * Notifications push de la communauté, facultatives (`notifyPush`). Seuls une réponse, une mention
 * et un message privé font sonner le téléphone : « j'aime », « réponse utile » et abonnements
 * restent dans la page Activité, comme l'écrit le réglage du profil, et une décision de modération
 * part déjà par e-mail. Un message privé s'annonce sans son contenu.
 */
export type PushableKind = 'comment' | 'reply' | 'mention';

export const PUSHABLE_KINDS: readonly string[] = [
  'comment',
  'reply',
  'mention',
];

/** Une réponse garde son intérêt quelques heures si le téléphone est éteint. */
const TTL_SECONDS = 12 * 60 * 60;

type Texts = Record<PushableKind | 'message', (handle: string) => string>;

const TEXTS: Record<MailLocale, Texts> = {
  fr: {
    comment: (h) => `@${h} a répondu à votre publication`,
    reply: (h) => `@${h} vous a répondu`,
    mention: (h) => `@${h} vous a mentionné`,
    message: (h) => `Nouveau message de @${h}`,
  },
  en: {
    comment: (h) => `@${h} replied to your post`,
    reply: (h) => `@${h} replied to you`,
    mention: (h) => `@${h} mentioned you`,
    message: (h) => `New message from @${h}`,
  },
  de: {
    comment: (h) => `@${h} hat auf Ihren Beitrag geantwortet`,
    reply: (h) => `@${h} hat Ihnen geantwortet`,
    mention: (h) => `@${h} hat Sie erwähnt`,
    message: (h) => `Neue Nachricht von @${h}`,
  },
  es: {
    comment: (h) => `@${h} ha respondido a tu publicación`,
    reply: (h) => `@${h} te ha respondido`,
    mention: (h) => `@${h} te ha mencionado`,
    message: (h) => `Nuevo mensaje de @${h}`,
  },
  it: {
    comment: (h) => `@${h} ha risposto al tuo post`,
    reply: (h) => `@${h} ti ha risposto`,
    mention: (h) => `@${h} ti ha menzionato`,
    message: (h) => `Nuovo messaggio da @${h}`,
  },
  pt: {
    comment: (h) => `@${h} respondeu à sua publicação`,
    reply: (h) => `@${h} respondeu-lhe`,
    mention: (h) => `@${h} mencionou-o`,
    message: (h) => `Nova mensagem de @${h}`,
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
  const t = TEXTS[resolveMailLocale(d.locale)];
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

/** Nouveau message privé : son auteur, jamais son texte. */
export function renderMessagePush(d: {
  handle: string;
  locale: string | null;
}): PushReminderPayload {
  const t = TEXTS[resolveMailLocale(d.locale)];
  return {
    title: t.message(d.handle),
    body: '',
    ttlSeconds: TTL_SECONDS,
    urgency: 'normal',
    data: {
      eventId: `message:${d.handle}`,
      locale: d.locale ?? 'fr',
      communityMessageFrom: d.handle,
    },
  };
}
