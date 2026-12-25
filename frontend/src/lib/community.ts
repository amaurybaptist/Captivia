/**
 * Communauté (volet social, phase 2 côté interface) : types des réponses de l'API `/community/*`,
 * appels, classement des erreurs et détection de l'ouverture du volet.
 *
 * Contrat : `backend/src/community/**` (DTO, codes d'erreur `CommunityErrorCode`, présentateur).
 * Règles de sécurité de l'affichage : tout texte venu de l'API est rendu en TEXTE BRUT (jamais de
 * HTML, jamais de lien cliquable), les images ne sont chargées que depuis l'origine des médias
 * autorisée par la CSP (`isAllowedMediaUrl`, src/lib/csp.ts).
 */
import { API_URL } from './config';
import { ApiError, authFetch, isBackendUnavailable } from './api';
import { mediaOriginFor } from './csp';
import { speciesDisplayName, type SpeciesNames } from './species';

// ---------------------------------------------------------------------------------------------
// Types (miroir de backend/src/community/community.presenter.ts et des services)
// ---------------------------------------------------------------------------------------------

export const POST_TYPES = ['PHOTO', 'QUESTION'] as const;
export type CommunityPostType = (typeof POST_TYPES)[number];

/** Catégories d'espèce du filtre (enum Prisma `CommunitySpeciesCategory`). */
export const COMMUNITY_CATEGORIES = ['MAMMAL', 'BIRD', 'REPTILE', 'FISH', 'AMPHIBIAN', 'ARACHNID', 'INSECT', 'OTHER'] as const;
export type CommunityCategory = (typeof COMMUNITY_CATEGORIES)[number];

/** Motifs de signalement et de décision : liste fermée (DSA art. 16 et 17). */
export const COMMUNITY_REASONS = [
  'SPAM',
  'HARASSMENT',
  'HATE',
  'VIOLENCE',
  'ANIMAL_WELFARE',
  'ILLEGAL_TRADE',
  'DANGEROUS_ADVICE',
  'NUDITY',
  'PERSONAL_DATA',
  'IMPERSONATION',
  'OTHER',
] as const;
export type CommunityReason = (typeof COMMUNITY_REASONS)[number];

export type ContentStatus = 'VISIBLE' | 'HIDDEN_AUTO' | 'HIDDEN_MODERATOR';

export interface CommunityAuthor {
  handle: string | null;
  avatarUrl: string | null;
}

export interface CommunityMedia {
  id: string;
  url: string;
  width: number;
  height: number;
  /** Description saisie par l'auteur (300 caractères au plus) ; absente : repli composé par `photoAlt`. */
  alt?: string | null;
}

/** Espèce du catalogue à laquelle une publication est rattachée : le thème où elle se range. */
export interface CommunityTopic {
  /** Clé GBIF, celle de la fiche espèce. */
  speciesId: number;
  species: string;
  names?: SpeciesNames;
  scientificName: string;
}

export interface TopicItem extends CommunityTopic {
  followedByMe: boolean;
}

export interface TopicDetail extends TopicItem {
  category: CommunityCategory;
  postCount: number;
  followerCount: number;
}

/** Membre dans une liste (recherche, suggestions, abonnés, abonnements). */
export interface MemberItem {
  handle: string;
  avatarUrl: string | null;
  bio: string | null;
  followedByMe: boolean;
}

export interface CommunityPost {
  id: string;
  type: CommunityPostType;
  body: string;
  speciesCategory: CommunityCategory | null;
  status: ContentStatus;
  createdAt: string;
  /** Dernière modification du texte par son auteur ; null : jamais modifiée. */
  editedAt?: string | null;
  author: CommunityAuthor;
  /** Animal montré par l'auteur : nom et espèce, rien d'autre (jamais le carnet). */
  animal: { name: string; species: string; names?: SpeciesNames; scientificName: string } | null;
  topic?: CommunityTopic | null;
  /** Enregistrée par moi (personne d'autre ne le sait). */
  savedByMe?: boolean;
  /** Pseudos mentionnés, en minuscules, dont le profil m'est visible. */
  mentions?: string[];
  media: CommunityMedia[];
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  isMine: boolean;
  helpfulCommentId: string | null;
}

export interface CommunityComment {
  id: string;
  postId: string;
  parentId: string | null;
  body: string;
  status: ContentStatus;
  createdAt: string;
  editedAt?: string | null;
  author: CommunityAuthor;
  mentions?: string[];
  isMine: boolean;
  isHelpful: boolean;
  replies?: CommunityComment[];
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export type PostDetail = CommunityPost & {
  comments: Page<CommunityComment>;
  /** Vue d'opérateur : la publication masquée d'un autre membre, lisible pour décider. */
  operatorView?: boolean;
  /** Pour l'auteur d'une publication masquée : la décision à lire. */
  decisionId?: string | null;
};

export type IneligibilityReason =
  | 'GUEST_ACCOUNT'
  | 'EMAIL_NOT_VERIFIED'
  | 'COMMUNITY_PROFILE_REQUIRED'
  | 'COMMUNITY_RULES_NOT_ACCEPTED'
  | 'COMMUNITY_SUSPENDED';

/** Qui peut m'écrire : tout le monde (en demande), les membres que je suis, personne. */
export const MESSAGE_POLICIES = ['EVERYONE', 'FOLLOWING', 'NOBODY'] as const;
export type MessagePolicy = (typeof MESSAGE_POLICIES)[number];

export interface MyProfile {
  handle: string;
  avatarUrl: string | null;
  bio?: string | null;
  rulesVersion: string;
  rulesAcceptedAt: string;
  suspendedUntil: string | null;
  createdAt: string;
  /** Activité : réponses à mes publications et à mes réponses. */
  notifyReplies: boolean;
  /** Activité : « j'aime » et réponses marquées utiles. */
  notifyReactions: boolean;
  /** Activité : nouveaux abonnés. */
  notifyFollows?: boolean;
  /** Activité : mentions de mon pseudo. */
  notifyMentions?: boolean;
  /** Messages privés annoncés sur mes appareils, sans leur contenu. */
  notifyMessages?: boolean;
  messagePolicy?: MessagePolicy;
  /** Réponses envoyées aussi sur les appareils où les notifications sont activées. */
  notifyPush: boolean;
}

/** `GET /community/profile` : mon profil (ou null) et ce qui m'empêche de publier. */
export interface CommunityMe {
  profile: MyProfile | null;
  /** Animaux que je montre sur mon profil. */
  shownAnimalIds?: string[];
  /**
   * Fin de la suspension de publication en cours (portée par le compte), même sans profil ;
   * null sans suspension. Absente d'une API antérieure : lue comme null.
   */
  suspendedUntil?: string | null;
  currentRulesVersion: string;
  canPublish: boolean;
  reasons: IneligibilityReason[];
  ageConfirmationRequired: boolean;
}

/** Animal montré sur un profil : nom, espèce et photo déjà publiée, jamais le carnet. */
export interface ShownAnimal {
  name: string;
  speciesId: number | null;
  species: string;
  names?: SpeciesNames;
  scientificName: string;
  photoUrl: string | null;
}

export interface PublicProfile {
  handle: string;
  avatarUrl: string | null;
  bio?: string | null;
  memberSince: string;
  postCount: number;
  followerCount?: number;
  followingCount?: number;
  followedByMe?: boolean;
  followsMe?: boolean;
  canMessage?: boolean;
  animals?: ShownAnimal[];
  isMe: boolean;
}

// Messages privés : une conversation se désigne par le pseudo de l'autre membre.

export type MessageBox = 'inbox' | 'requests';

export interface PrivateMessage {
  id: string;
  body: string;
  sentByMe: boolean;
  createdAt: string;
}

export interface ConversationItem {
  handle: string;
  avatarUrl: string | null;
  lastMessageAt: string;
  lastMessage: { body: string; sentByMe: boolean } | null;
  unread: number;
}

/** `sent` : ma demande attend une réponse ; `received` : la sienne attend la mienne. */
export type ConversationState = 'none' | 'open' | 'sent' | 'received';

export interface Conversation {
  member: { handle: string; avatarUrl: string | null };
  state: ConversationState;
  canWrite: boolean;
  /** Mon premier message partira en demande. */
  asRequest: boolean;
  /** Du plus récent au plus ancien. */
  items: PrivateMessage[];
  nextCursor: string | null;
}

export interface BlockedMember {
  handle: string;
  avatarUrl: string | null;
  blockedAt: string;
}

export const ACTIVITY_KINDS = ['comment', 'reply', 'mention', 'like', 'helpful', 'follow', 'moderation'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** Ligne de la page « Activité » (`GET /community/me/notifications`), déjà regroupée par l'API. */
export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  /** Nombre d'événements réunis depuis la dernière lecture. */
  count: number;
  read: boolean;
  at: string;
  actor: CommunityAuthor | null;
  post: { id: string; type: CommunityPostType; excerpt: string; imageUrl: string | null } | null;
  commentId: string | null;
  excerpt: string | null;
  decision: { id: string; action: ModerationActionType; targetType: ModerationTarget; appealStatus: AppealStatus } | null;
}

export type ModerationActionType = 'AUTO_HIDE' | 'HIDE' | 'RESTORE' | 'DELETE' | 'DISMISS' | 'SUSPEND' | 'UNSUSPEND';
export type ModerationTarget = 'POST' | 'COMMENT' | 'USER' | 'BIO' | 'MESSAGE';
export type AppealStatus = 'NONE' | 'PENDING' | 'UPHELD' | 'REVERSED';

/**
 * Contenu visé par une décision : sa nature, et s'il existe encore (`exists: false` : supprimé, le
 * contenu n'est jamais renvoyé).
 */
export interface DecisionTarget {
  type: ModerationTarget;
  exists: boolean;
}

/** Décision de modération telle que la voit son destinataire (jamais l'opérateur). */
export interface ModerationDecision {
  id: string;
  action: ModerationActionType;
  targetType: ModerationTarget;
  /** Null pour un profil, ou quand le contenu a été supprimé. */
  targetId: string | null;
  /** Côté destinataire (`/community/me/decisions`) ; absent des vues d'opérateur. */
  target?: DecisionTarget;
  reason: CommunityReason | null;
  statement: string;
  automated: boolean;
  suspendedUntil: string | null;
  createdAt: string;
  appealStatus: AppealStatus;
  appealDeadline: string | null;
  canAppeal: boolean;
  appealStatement: string | null;
  appealResolvedAt: string | null;
  contactEmail?: string | null;
}

/** Contenu vu par un opérateur (pseudo de l'auteur, jamais son e-mail). */
export interface ModerationContent {
  targetType: 'POST' | 'COMMENT';
  targetId: string;
  postId: string;
  postType: CommunityPostType | null;
  body: string;
  status: ContentStatus;
  hiddenAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  editedAt?: string | null;
  media: CommunityMedia[];
  authorHandle: string | null;
  /** Mon propre contenu : un autre opérateur doit décider. */
  isMine?: boolean;
}

export interface QueueItem extends ModerationContent {
  openReports: number;
  firstReportedAt: string | null;
  reasons: Partial<Record<CommunityReason, number>>;
  details: { details: string | null; reason: CommunityReason; createdAt: string }[];
}

/** Membre signalé (`GET /community/moderation/members`). */
export interface ReportedMember {
  handle: string;
  avatarUrl: string | null;
  bio?: string | null;
  memberSince: string;
  suspendedUntil: string | null;
  isMe: boolean;
  openReports: number;
  firstReportedAt: string | null;
  reasons: Partial<Record<CommunityReason, number>>;
  details: { details: string | null; reason: CommunityReason; createdAt: string }[];
  /** Dernières décisions prises sur ce membre. */
  decisions: Pick<ModerationDecision, 'id' | 'action' | 'targetType' | 'reason' | 'createdAt'>[];
}

/** Extrait joint à un signalement : l'opérateur ne voit rien d'autre de la conversation. */
export interface MessageExcerpt {
  body: string;
  sentAt: string;
  context: { fromReporter: boolean; body: string; at: string }[];
}

/** Message privé signalé (`GET /community/moderation/messages`) ; `id` est celui du signalement. */
export interface ReportedMessage extends MessageExcerpt {
  id: string;
  reason: CommunityReason;
  details: string | null;
  reportedAt: string;
  senderHandle: string | null;
  suspendedUntil: string | null;
  isMe: boolean;
  decisions: Pick<ModerationDecision, 'id' | 'action' | 'targetType' | 'reason' | 'createdAt'>[];
}

/** Ce qui attend une décision (`GET /community/moderation/counts`). */
export interface ModerationCounts {
  reports: number;
  members: number;
  messages?: number;
  appeals: number;
  hidden: number;
}

/** Page d'une file de modération (décalage, pas de curseur : la file bouge quand on décide). */
export interface ModerationPage<T> {
  items: T[];
  nextOffset: number | null;
}

export interface LogItem extends ModerationDecision {
  /** Suspension en cours, que cette décision permet de lever (même si le membre est parti). */
  canLift?: boolean;
  subjectHandle: string | null;
  operatorHandle: string | null;
  reportCount: number;
  notifiedAt: string | null;
  appealText: string | null;
}

/**
 * Signalement que j'ai émis (`GET /community/me/reports`) : statut et décision prise. Lecture
 * tolérante (une API antérieure répond 404 : la section est alors masquée).
 */
export interface MyReport {
  id: string;
  targetType: ModerationTarget;
  /** Null : contenu disparu, ou signalement d'un membre. */
  targetId: string | null;
  targetHandle?: string | null;
  targetExists?: boolean;
  reason: CommunityReason | null;
  status: 'OPEN' | 'ACTIONED' | 'DISMISSED';
  createdAt: string;
  resolvedAt: string | null;
  decision: {
    action: ModerationActionType;
    /** Contenu retiré (masqué ou supprimé). */
    contentRemoved: boolean;
    reason: CommunityReason | null;
    decidedAt: string;
  } | null;
}

export interface AppealItem extends ModerationDecision {
  subjectHandle: string | null;
  appealText: string | null;
  appealedAt?: string | null;
  content: ModerationContent | null;
  /** Recours sur un message privé : l'extrait signalé. */
  message?: MessageExcerpt | null;
  /** Pourquoi je ne peux pas trancher : recours qui me concerne, ou décision que j'ai prise. */
  blockedBy?: 'OWN_CASE' | 'SAME_OPERATOR' | null;
}

/**
 * Version du texte des règles affiché par `/communaute/regles` (messages `community.rules.*`).
 * Doit suivre `COMMUNITY_RULES_VERSION` (backend/src/community/community.constants.ts) : quand
 * l'API annonce une autre version, le texte est à mettre à jour avant de la publier.
 */
export const COMMUNITY_RULES_TEXT_VERSION = '2026-10';

/** Bornes alignées sur backend/src/community/community.constants.ts. */
export const COMMUNITY_LIMITS = {
  handleMin: 3,
  handleMax: 30,
  postBody: 2000,
  commentBody: 1000,
  reportDetails: 500,
  statementMin: 10,
  statementMax: 2000,
  appealMin: 10,
  appealMax: 2000,
  photosMin: 1,
  photosMax: 4,
  questionPhotosMax: 1,
  mediaAlt: 300,
  suspensionMaxDays: 365,
  feedPageSize: 20,
  searchMin: 2,
  searchMax: 80,
  bio: 160,
  shownAnimals: 6,
  mentions: 5,
  message: 1000,
} as const;

/**
 * Format d'un pseudo, vérifié avant l'envoi (miroir de `checkHandle`, backend/src/community/handle.ts) :
 * 3 à 30 caractères parmi lettres ASCII, chiffres, « _ » et « . », sans « _ » ni « . » au bord ni
 * doublé, pas uniquement des chiffres. Les mots réservés restent vérifiés par l'API.
 */
export function isValidHandleFormat(raw: string): boolean {
  const handle = raw.normalize('NFKC').trim().replace(/^@/, '');
  return (
    /^[A-Za-z0-9_.]{3,30}$/.test(handle) &&
    !/^[._]|[._]$/.test(handle) &&
    !/[._]{2}/.test(handle) &&
    !/^[0-9._]+$/.test(handle)
  );
}

export function normalizeHandleInput(raw: string): string {
  return raw.normalize('NFKC').trim().replace(/^@/, '');
}

// Ouverture du volet (drapeau de build et détection par l'API) : `community-availability.ts`.
export * from './community-availability';

// ---------------------------------------------------------------------------------------------
// Médias
// ---------------------------------------------------------------------------------------------

/**
 * Vrai si l'image est servie par l'origine des médias autorisée en `img-src` (bucket public via
 * `NEXT_PUBLIC_MEDIA_BASE_URL`, sinon l'API elle-même — pilote local). Toute autre URL est
 * remplacée par une silhouette : la CSP ne bloque jamais une image affichée.
 */
export function isAllowedMediaUrl(
  url: string | null | undefined,
  mediaBaseUrl: string | null | undefined = process.env.NEXT_PUBLIC_MEDIA_BASE_URL,
  apiUrl: string = API_URL,
): boolean {
  if (!url) return false;
  const origin = mediaOriginFor({ mediaBaseUrl, apiUrl });
  if (!origin) return false;
  try {
    const parsed = new URL(url);
    return parsed.origin === origin && (parsed.protocol === 'https:' || parsed.protocol === 'http:');
  } catch {
    return false;
  }
}

/** Nom d'espèce d'un animal montré, dans la langue du lecteur s'il existe (comme les fiches). */
export function animalSpeciesName(animal: { species: string; names?: SpeciesNames; scientificName: string }, locale: string) {
  return speciesDisplayName(locale, animal.species, animal.scientificName, animal.names);
}

/**
 * Texte alternatif d'une photo publiée : la description de l'auteur (`media[index].alt`) si elle
 * existe, sinon un repli composé à partir de la légende (tronquée), de l'animal montré, puis de
 * l'auteur.
 */
export function photoAlt(
  post: Pick<CommunityPost, 'body' | 'animal' | 'author'> & { media?: Pick<CommunityMedia, 'alt'>[] },
  index: number,
  total: number,
  labels: { photoOf: (n: number, total: number) => string; byAuthor: (handle: string) => string; fallback: string },
  locale = 'fr',
): string {
  const own = post.media?.[index]?.alt?.replace(/\s+/g, ' ').trim();
  if (own) return own;
  const prefix = total > 1 ? `${labels.photoOf(index + 1, total)} · ` : '';
  const caption = post.body.replace(/\s+/g, ' ').trim();
  if (caption) return `${prefix}${caption.length > 120 ? `${caption.slice(0, 119)}…` : caption}`;
  if (post.animal) return `${prefix}${post.animal.name}, ${animalSpeciesName(post.animal, locale).name}`;
  if (post.author.handle) return `${prefix}${labels.byAuthor(post.author.handle)}`;
  return `${prefix}${labels.fallback}`;
}

// ---------------------------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------------------------

/**
 * Date relative courte d'une publication : « il y a 5 min », « hier », puis la date
 * (« 21 sept. », l'année si elle diffère). `justNow` pour moins d'une minute.
 */
export function formatPostTime(iso: string, locale: string, justNow: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diff = (now.getTime() - date.getTime()) / 1000;
  if (diff < 60) return justNow;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  if (diff < 3600) return rtf.format(-Math.floor(diff / 60), 'minute');
  if (diff < 86400) return rtf.format(-Math.floor(diff / 3600), 'hour');
  if (diff < 7 * 86400) return rtf.format(-Math.floor(diff / 86400), 'day');
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(date);
}

export function formatLongDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

/** Version des règles (`2026-10`) telle qu'on la lit : « octobre 2026 ». Un autre format reste tel quel. */
export function formatRulesVersion(version: string, locale: string): string {
  const parts = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(version);
  if (!parts) return version;
  const month = new Date(Date.UTC(Number(parts[1]), Number(parts[2]) - 1, 1));
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(month);
}

// ---------------------------------------------------------------------------------------------
// Erreurs
// ---------------------------------------------------------------------------------------------

/**
 * Clé de message (namespace `community.errors`) d'une erreur de l'API. Jamais le texte brut de
 * l'API à l'écran (DESIGN.md § 2) : chaque code connu a son texte, le reste un message générique.
 */
export type CommunityErrorKey =
  | 'network'
  | 'session'
  | 'guest'
  | 'emailNotVerified'
  | 'ageRequired'
  | 'profileRequired'
  | 'profileExists'
  | 'rulesNotAccepted'
  | 'suspended'
  | 'rateLimited'
  | 'linksNotAllowed'
  | 'handleInvalid'
  | 'handleReserved'
  | 'handleTaken'
  | 'handleOffensive'
  | 'mediaType'
  | 'mediaTooLarge'
  | 'mediaInvalid'
  | 'mediaDimensions'
  | 'mediaBusy'
  | 'cannotReportOwn'
  | 'cannotBlockSelf'
  | 'appealNotAllowed'
  | 'bodyRequired'
  | 'invalidParent'
  | 'notAuthor'
  | 'editLocked'
  | 'contentHidden'
  | 'ownCase'
  | 'sameOperator'
  | 'statementRequired'
  | 'cannotFollowSelf'
  | 'tooManyMentions'
  | 'tooManyTopics'
  | 'cannotMessageSelf'
  | 'messagesClosed'
  | 'messagePending'
  | 'notFound'
  | 'forbidden'
  | 'generic';

const CODE_TO_KEY: Record<string, CommunityErrorKey> = {
  GUEST_ACCOUNT: 'guest',
  EMAIL_NOT_VERIFIED: 'emailNotVerified',
  AGE_CONFIRMATION_REQUIRED: 'ageRequired',
  COMMUNITY_PROFILE_REQUIRED: 'profileRequired',
  COMMUNITY_PROFILE_EXISTS: 'profileExists',
  COMMUNITY_RULES_NOT_ACCEPTED: 'rulesNotAccepted',
  COMMUNITY_RULES_VERSION_MISMATCH: 'rulesNotAccepted',
  COMMUNITY_SUSPENDED: 'suspended',
  COMMUNITY_RATE_LIMITED: 'rateLimited',
  COMMUNITY_LINKS_NOT_ALLOWED: 'linksNotAllowed',
  HANDLE_INVALID: 'handleInvalid',
  HANDLE_RESERVED: 'handleReserved',
  HANDLE_TAKEN: 'handleTaken',
  HANDLE_OFFENSIVE: 'handleOffensive',
  MEDIA_UNSUPPORTED_TYPE: 'mediaType',
  MEDIA_TOO_LARGE: 'mediaTooLarge',
  MEDIA_INVALID_IMAGE: 'mediaInvalid',
  MEDIA_BUSY: 'mediaBusy',
  COMMUNITY_INVALID_MEDIA: 'mediaInvalid',
  COMMUNITY_CANNOT_REPORT_OWN: 'cannotReportOwn',
  COMMUNITY_CANNOT_BLOCK_SELF: 'cannotBlockSelf',
  COMMUNITY_APPEAL_NOT_ALLOWED: 'appealNotAllowed',
  COMMUNITY_BODY_REQUIRED: 'bodyRequired',
  COMMUNITY_INVALID_PARENT: 'invalidParent',
  COMMUNITY_NOT_POST_AUTHOR: 'notAuthor',
  COMMUNITY_NOT_A_QUESTION: 'generic',
  COMMUNITY_EDIT_LOCKED: 'editLocked',
  COMMUNITY_CONTENT_HIDDEN: 'contentHidden',
  COMMUNITY_OWN_CASE: 'ownCase',
  COMMUNITY_APPEAL_SAME_OPERATOR: 'sameOperator',
  COMMUNITY_STATEMENT_REQUIRED: 'statementRequired',
  COMMUNITY_CANNOT_FOLLOW_SELF: 'cannotFollowSelf',
  COMMUNITY_TOO_MANY_MENTIONS: 'tooManyMentions',
  COMMUNITY_TOO_MANY_TOPICS: 'tooManyTopics',
  COMMUNITY_CANNOT_MESSAGE_SELF: 'cannotMessageSelf',
  COMMUNITY_MESSAGES_CLOSED: 'messagesClosed',
  COMMUNITY_MESSAGE_REQUEST_PENDING: 'messagePending',
};

export function communityErrorKey(err: unknown): CommunityErrorKey {
  if (isBackendUnavailable(err)) return 'network';
  if (!(err instanceof ApiError)) return 'generic';
  if (err.code && Object.prototype.hasOwnProperty.call(CODE_TO_KEY, err.code)) return CODE_TO_KEY[err.code];
  // Codes à venir ou inconnus : tolérance par famille plutôt qu'un blocage (revue de sécurité du
  // backend : refus des dimensions extrêmes, pseudos réservés plus strictement…).
  const code = err.code ?? '';
  if (/DIMENSION|RATIO|PIXEL/i.test(code)) return 'mediaDimensions';
  if (/^MEDIA_/i.test(code)) return err.status === 413 ? 'mediaTooLarge' : 'mediaInvalid';
  if (/HANDLE/i.test(code)) return err.status === 409 ? 'handleTaken' : 'handleReserved';
  if (/SUSPEND/i.test(code)) return 'suspended';
  if (err.status === 429) return 'rateLimited';
  if (err.status === 413) return 'mediaTooLarge';
  if (err.status === 415) return 'mediaType';
  if (err.status === 401) return 'session';
  if (err.status === 404) return 'notFound';
  if (err.status === 403) return 'forbidden';
  return 'generic';
}

/** Lecture par l'adresse : un identifiant mal formé (400) est, pour le lecteur, une page qui n'existe pas. */
export function lookupErrorKey(err: unknown): CommunityErrorKey {
  return err instanceof ApiError && err.status === 400 ? 'notFound' : communityErrorKey(err);
}

/** Raisons d'inéligibilité → clé d'erreur (même texte qu'un refus de l'API). */
export function reasonToErrorKey(reason: IneligibilityReason): CommunityErrorKey {
  return CODE_TO_KEY[reason] ?? 'generic';
}

// ---------------------------------------------------------------------------------------------
// Appels
// ---------------------------------------------------------------------------------------------

type Json = Record<string, unknown> | unknown[];

async function call<T>(token: string, path: string, init: RequestInit = {}, timeoutMs?: number): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (init.body !== undefined && !(init.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await authFetch(`${API_URL}${path}`, { ...init, headers }, timeoutMs ? { timeoutMs } : undefined);
  if (response.status === 204) return undefined as T;
  let data: unknown = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) {
    const body = (data ?? {}) as { message?: unknown; code?: unknown };
    const message = Array.isArray(body.message) ? body.message.join(' ; ') : typeof body.message === 'string' ? body.message : response.statusText;
    throw new ApiError(response.status, message || `HTTP ${response.status}`, typeof body.code === 'string' ? body.code : undefined);
  }
  return data as T;
}

const jsonBody = (value: Json) => JSON.stringify(value);
const enc = encodeURIComponent;

function query(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export interface FeedFilters {
  category?: CommunityCategory | null;
  type?: CommunityPostType | null;
  /** Mots cherchés dans le texte, le pseudo et l'espèce. */
  q?: string | null;
  /** `following` : membres et thèmes suivis. */
  scope?: 'all' | 'following';
  speciesId?: number | string | null;
}

/** Jeton d'envoi : un message renvoyé après une coupure n'est enregistré qu'une fois. */
export function newClientKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Pas de contexte sécurisé (pilote local en HTTP) : même forme, tirée de getRandomValues.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const communityApi = {
  rules: (token: string) => call<{ version: string }>(token, '/community/rules'),
  me: (token: string) => call<CommunityMe>(token, '/community/profile'),
  activate: (token: string, body: { handle: string; acceptRules: true; rulesVersion: string; ageConfirmed?: boolean }) =>
    call<MyProfile>(token, '/community/profile', { method: 'POST', body: jsonBody(body) }),
  updateProfile: (
    token: string,
    body: {
      handle?: string;
      avatarMediaId?: string | null;
      acceptRulesVersion?: string;
      notifyReplies?: boolean;
      notifyReactions?: boolean;
      notifyPush?: boolean;
      notifyFollows?: boolean;
      notifyMentions?: boolean;
      notifyMessages?: boolean;
      messagePolicy?: MessagePolicy;
      bio?: string | null;
      shownAnimalIds?: string[];
    },
  ) =>
    call<MyProfile>(token, '/community/profile', { method: 'PATCH', body: jsonBody(body) }),
  leave: (token: string) => call<void>(token, '/community/profile', { method: 'DELETE' }),

  publicProfile: (token: string, handle: string) => call<PublicProfile>(token, `/community/users/${enc(handle)}`),
  userPosts: (token: string, handle: string, cursor?: string | null, type?: CommunityPostType | null) =>
    call<Page<CommunityPost>>(token, `/community/users/${enc(handle)}/posts${query({ cursor, limit: COMMUNITY_LIMITS.feedPageSize, type })}`),

  follow: (token: string, handle: string) => call<{ following: boolean }>(token, `/community/users/${enc(handle)}/follow`, { method: 'PUT' }),
  unfollow: (token: string, handle: string) => call<{ following: boolean }>(token, `/community/users/${enc(handle)}/follow`, { method: 'DELETE' }),
  followers: (token: string, cursor?: string | null) => call<Page<MemberItem>>(token, `/community/me/followers${query({ cursor })}`),
  following: (token: string, cursor?: string | null) => call<Page<MemberItem>>(token, `/community/me/following${query({ cursor })}`),
  removeFollower: (token: string, handle: string) => call<void>(token, `/community/me/followers/${enc(handle)}`, { method: 'DELETE' }),
  suggestions: (token: string) => call<{ members: MemberItem[]; topics: TopicItem[] }>(token, '/community/suggestions'),
  searchMembers: (token: string, q: string, cursor?: string | null) =>
    call<Page<MemberItem>>(token, `/community/search/members${query({ q, cursor })}`),

  topics: (token: string, q: string) => call<{ items: TopicItem[] }>(token, `/community/topics${query({ q })}`),
  myTopics: (token: string) => call<{ items: TopicItem[] }>(token, '/community/me/topics'),
  topic: (token: string, speciesId: number | string) => call<TopicDetail>(token, `/community/topics/${enc(String(speciesId))}`),
  followTopic: (token: string, speciesId: number | string) => call<unknown>(token, `/community/topics/${enc(String(speciesId))}/follow`, { method: 'PUT' }),
  unfollowTopic: (token: string, speciesId: number | string) => call<unknown>(token, `/community/topics/${enc(String(speciesId))}/follow`, { method: 'DELETE' }),

  save: (token: string, id: string) => call<{ saved: boolean }>(token, `/community/posts/${enc(id)}/save`, { method: 'PUT' }),
  unsave: (token: string, id: string) => call<{ saved: boolean }>(token, `/community/posts/${enc(id)}/save`, { method: 'DELETE' }),
  saved: (token: string, cursor?: string | null) =>
    call<Page<CommunityPost>>(token, `/community/me/saved${query({ cursor, limit: COMMUNITY_LIMITS.feedPageSize })}`),

  conversations: (token: string, box: MessageBox, cursor?: string | null) =>
    call<Page<ConversationItem>>(token, `/community/messages${query({ box, cursor })}`),
  unreadMessages: (token: string) => call<{ unread: number; requests: number }>(token, '/community/messages/unread'),
  conversation: (token: string, handle: string, cursor?: string | null) =>
    call<Conversation>(token, `/community/messages/with/${enc(handle)}${query({ cursor })}`),
  sendMessage: (token: string, handle: string, body: { body: string; clientKey: string }) =>
    call<PrivateMessage>(token, `/community/messages/with/${enc(handle)}`, { method: 'POST', body: jsonBody(body) }),
  acceptConversation: (token: string, handle: string) =>
    call<unknown>(token, `/community/messages/with/${enc(handle)}/accept`, { method: 'POST' }),
  readConversation: (token: string, handle: string, messageId: string) =>
    call<void>(token, `/community/messages/with/${enc(handle)}/read`, { method: 'POST', body: jsonBody({ messageId }) }),
  deleteConversation: (token: string, handle: string) => call<void>(token, `/community/messages/with/${enc(handle)}`, { method: 'DELETE' }),
  reportMessage: (token: string, id: string, body: { reason: CommunityReason; details?: string }) =>
    call<{ reported: true; alreadyReported: boolean }>(token, `/community/messages/${enc(id)}/report`, { method: 'POST', body: jsonBody(body) }),

  reportUser: (token: string, handle: string, body: { reason: CommunityReason; details?: string }) =>
    call<{ reported: true; alreadyReported: boolean }>(token, `/community/users/${enc(handle)}/report`, { method: 'POST', body: jsonBody(body) }),

  activity: (token: string, cursor?: string | null) => call<Page<ActivityItem>>(token, `/community/me/notifications${query({ cursor, limit: 30 })}`),
  unreadActivity: (token: string) => call<{ count: number }>(token, '/community/me/notifications/unread'),
  /** Une ligne ouverte (`ids`), celles d'une publication (`postId`), ou toutes. Rend le nombre restant. */
  markActivityRead: (token: string, only: { ids?: string[]; postId?: string } = {}) =>
    call<{ count: number }>(token, '/community/me/notifications/read', { method: 'POST', body: jsonBody(only) }),

  blocks: (token: string) => call<{ items: BlockedMember[] }>(token, '/community/blocks'),
  block: (token: string, handle: string) => call<{ handle: string; blocked: true }>(token, `/community/blocks/${enc(handle)}`, { method: 'PUT' }),
  unblock: (token: string, handle: string) =>
    call<{ handle: string; blocked: false }>(token, `/community/blocks/${enc(handle)}`, { method: 'DELETE' }),

  feed: (token: string, filters: FeedFilters, cursor?: string | null) =>
    call<Page<CommunityPost>>(
      token,
      `/community/posts${query({ cursor, limit: COMMUNITY_LIMITS.feedPageSize, category: filters.category, type: filters.type, q: filters.q, scope: filters.scope === 'following' ? 'following' : null, speciesId: filters.speciesId })}`,
    ),
  createPost: (
    token: string,
    body: {
      type: CommunityPostType;
      body?: string;
      mediaIds?: string[];
      /** Description de chaque image, dans l'ordre de `mediaIds` (chaîne vide : aucune). */
      mediaAlts?: string[];
      animalId?: string;
      /** Thème choisi ; sans effet si `animalId` est donné (l'espèce de l'animal prime). */
      speciesId?: number;
      speciesCategory?: CommunityCategory;
    },
  ) => call<CommunityPost>(token, '/community/posts', { method: 'POST', body: jsonBody(body) }),
  post: (token: string, id: string) => call<PostDetail>(token, `/community/posts/${enc(id)}`),
  editPost: (token: string, id: string, body: { body?: string; mediaAlts?: string[] }) =>
    call<CommunityPost>(token, `/community/posts/${enc(id)}`, { method: 'PATCH', body: jsonBody(body) }),
  deletePost: (token: string, id: string) => call<void>(token, `/community/posts/${enc(id)}`, { method: 'DELETE' }),
  comments: (token: string, id: string, cursor?: string | null) =>
    call<Page<CommunityComment>>(token, `/community/posts/${enc(id)}/comments${query({ cursor, limit: 50 })}`),
  comment: (token: string, id: string, body: { body: string; parentId?: string }) =>
    call<CommunityComment>(token, `/community/posts/${enc(id)}/comments`, { method: 'POST', body: jsonBody(body) }),
  like: (token: string, id: string) => call<{ liked: true; likeCount: number }>(token, `/community/posts/${enc(id)}/like`, { method: 'PUT' }),
  unlike: (token: string, id: string) =>
    call<{ liked: false; likeCount: number }>(token, `/community/posts/${enc(id)}/like`, { method: 'DELETE' }),
  reportPost: (token: string, id: string, body: { reason: CommunityReason; details?: string }) =>
    call<{ reported: true; alreadyReported: boolean }>(token, `/community/posts/${enc(id)}/report`, { method: 'POST', body: jsonBody(body) }),

  editComment: (token: string, id: string, body: string) =>
    call<CommunityComment>(token, `/community/comments/${enc(id)}`, { method: 'PATCH', body: jsonBody({ body }) }),
  deleteComment: (token: string, id: string) => call<void>(token, `/community/comments/${enc(id)}`, { method: 'DELETE' }),
  markHelpful: (token: string, id: string) =>
    call<{ postId: string; helpfulCommentId: string | null }>(token, `/community/comments/${enc(id)}/helpful`, { method: 'PUT' }),
  unmarkHelpful: (token: string, id: string) =>
    call<{ postId: string; helpfulCommentId: string | null }>(token, `/community/comments/${enc(id)}/helpful`, { method: 'DELETE' }),
  reportComment: (token: string, id: string, body: { reason: CommunityReason; details?: string }) =>
    call<{ reported: true; alreadyReported: boolean }>(token, `/community/comments/${enc(id)}/report`, { method: 'POST', body: jsonBody(body) }),

  /** Mes signalements et leur suite ; 404 tant que la route n'existe pas (l'appelant masque la section). */
  myReports: async (token: string, cursor?: string | null): Promise<Page<MyReport>> => {
    const data = await call<unknown>(token, `/community/me/reports${query({ cursor })}`);
    const raw = Array.isArray(data) ? data : ((data as { items?: unknown })?.items ?? []);
    const items = (Array.isArray(raw) ? raw : [])
      .filter((r): r is MyReport => typeof (r as MyReport)?.id === 'string')
      // `decision` absente = pas encore de décision.
      .map((r) => ({ ...r, decision: r.decision ?? null }));
    const next = Array.isArray(data) ? null : (data as { nextCursor?: unknown })?.nextCursor;
    return { items, nextCursor: typeof next === 'string' ? next : null };
  },
  myDecisions: (token: string, cursor?: string | null) =>
    call<Page<ModerationDecision> & { contactEmail: string | null }>(token, `/community/me/decisions${query({ cursor })}`),
  myDecision: (token: string, id: string) => call<ModerationDecision>(token, `/community/me/decisions/${enc(id)}`),
  appeal: (token: string, id: string, text: string) =>
    call<ModerationDecision>(token, `/community/me/decisions/${enc(id)}/appeal`, { method: 'POST', body: jsonBody({ text }) }),

  /** Téléversement (multipart, champ `file`) : renvoie l'identifiant à passer dans `mediaIds`. */
  uploadMedia: (token: string, file: Blob, filename = 'photo.jpg') => {
    const form = new FormData();
    form.append('file', file, filename);
    // Réseau mobile : un envoi d'image peut dépasser les 15 s par défaut.
    return call<CommunityMedia>(token, '/community/media', { method: 'POST', body: form }, 60_000);
  },
};

type Statement = { statement: string };
type Decision = Statement & { reason: CommunityReason };

const decide = (token: string, path: string, body: Json) =>
  call<ModerationDecision>(token, `/community/moderation/${path}`, { method: 'POST', body: jsonBody(body) });

/** File de modération (opérateurs, e-mail vérifié). */
export const moderationApi = {
  counts: (token: string) => call<ModerationCounts>(token, '/community/moderation/counts'),
  queue: (token: string, offset = 0) => call<ModerationPage<QueueItem>>(token, `/community/moderation/queue${query({ offset })}`),
  members: (token: string, offset = 0) => call<ModerationPage<ReportedMember>>(token, `/community/moderation/members${query({ offset })}`),
  hidden: (token: string, offset = 0) => call<ModerationPage<ModerationContent>>(token, `/community/moderation/hidden${query({ offset })}`),
  appeals: (token: string, offset = 0) => call<ModerationPage<AppealItem>>(token, `/community/moderation/appeals${query({ offset })}`),
  log: (token: string, cursor?: string | null) => call<Page<LogItem>>(token, `/community/moderation/log${query({ cursor })}`),
  hide: (token: string, kind: 'posts' | 'comments', id: string, body: Decision) => decide(token, `${kind}/${enc(id)}/hide`, body),
  remove: (token: string, kind: 'posts' | 'comments', id: string, body: Decision) => decide(token, `${kind}/${enc(id)}/delete`, body),
  restore: (token: string, kind: 'posts' | 'comments', id: string, body: Statement) => decide(token, `${kind}/${enc(id)}/restore`, body),
  dismiss: (token: string, kind: 'posts' | 'comments', id: string, body: Statement) => decide(token, `${kind}/${enc(id)}/dismiss`, body),
  suspend: (token: string, handle: string, body: Decision & { days: number }) => decide(token, `users/${enc(handle)}/suspend`, body),
  /** Par la décision, pas par le pseudo : le membre a pu en changer ou partir. */
  liftSuspension: (token: string, decisionId: string, body: Statement) => decide(token, `decisions/${enc(decisionId)}/unsuspend`, body),
  removeAvatar: (token: string, handle: string, body: Decision) => decide(token, `users/${enc(handle)}/avatar/remove`, body),
  removeBio: (token: string, handle: string, body: Decision) => decide(token, `users/${enc(handle)}/bio/remove`, body),
  messages: (token: string, offset = 0) => call<ModerationPage<ReportedMessage>>(token, `/community/moderation/messages${query({ offset })}`),
  /** Par le signalement : l'opérateur n'a aucun accès à la conversation. */
  removeMessage: (token: string, reportId: string, body: Decision) => decide(token, `messages/${enc(reportId)}/delete`, body),
  dismissMessage: (token: string, reportId: string, body: Statement) => decide(token, `messages/${enc(reportId)}/dismiss`, body),
  /** L'auteur a pu quitter la communauté : son pseudo ne mène plus nulle part, son compte reste. */
  suspendSender: (token: string, reportId: string, body: Decision & { days: number }) => decide(token, `messages/${enc(reportId)}/suspend`, body),
  resetHandle: (token: string, handle: string, body: Decision) => decide(token, `users/${enc(handle)}/handle/reset`, body),
  dismissMember: (token: string, handle: string, body: Statement) => decide(token, `users/${enc(handle)}/dismiss`, body),
  resolveAppeal: (token: string, id: string, body: Statement & { outcome: 'UPHELD' | 'REVERSED' }) => decide(token, `appeals/${enc(id)}/resolve`, body),
};

/**
 * Image d'un contenu masqué : retirée de l'adresse publique, l'API ne la rend qu'à son auteur et aux
 * opérateurs, sur présentation de la session (un `<img>` n'envoie pas d'en-tête).
 */
export async function hiddenMediaObjectUrl(token: string, url: string): Promise<string> {
  const key = new URL(url).pathname.split('/').pop() ?? '';
  const response = await authFetch(`${API_URL}/community/media/${enc(key)}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new ApiError(response.status, `HTTP ${response.status}`);
  return URL.createObjectURL(await response.blob());
}
