/**
 * Durées de conservation appliquées par le job de maintenance (W2-08, LEG-09).
 * Toute modification doit être reportée dans `docs/legal/registre-traitements.md`,
 * `docs/RUNBOOK.md` (§ « Purge et rétention ») et la politique de confidentialité.
 */

import {
  ACTIVITY_RETENTION_DAYS,
  MESSAGE_RETENTION_DAYS,
} from '../community/community.constants';
import { RANKING_WINDOW_DAYS } from '../quiz/quiz.constants';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Clé du verrou consultatif Postgres du job de maintenance (constante propre au job). */
export const MAINTENANCE_LOCK_KEY = 4_731_202_612;

/** Lignes supprimées par requête DELETE (lots courts : verrous brefs, journal WAL lissé). */
export const MAINTENANCE_BATCH_SIZE = 1000;

/** Borne par table et par exécution (anti-emballement) : le reste part le lendemain. */
export const MAINTENANCE_MAX_PER_TABLE = 50_000;

/** Événements de rappel (`NotificationEvent`) : conservés 90 jours après leur date prévue. */
export const NOTIFICATION_EVENT_RETENTION_DAYS = 90;

/**
 * Refresh tokens : conservés 30 jours après leur expiration ou leur révocation (enquête sur une
 * session suspecte, détection de réutilisation d'un jeton roté), puis supprimés.
 */
export const REFRESH_TOKEN_GRACE_DAYS = 30;

/**
 * Communauté : journal des décisions de modération et signalements traités (ACTIONED / DISMISSED),
 * conservés 365 jours (motivation des décisions, recours ouvert 6 mois — DSA art. 17 et 20), puis
 * supprimés. Les signalements encore ouverts ne sont jamais purgés.
 */
export const COMMUNITY_MODERATION_RETENTION_DAYS = 365;

/** Communauté : tentatives de téléversement conservées 24 h (limite horaire par compte). */
export const UPLOAD_ATTEMPT_RETENTION_HOURS = 24;

/**
 * Jetons de push natif (W6-07) non réenregistrés par l'app depuis 270 jours : supprimés. FCM
 * considère lui-même périmé un jeton Android inactif depuis 270 jours ; l'app réenregistre le sien
 * à chaque lancement et retour au premier plan.
 */
export const DEVICE_TOKEN_RETENTION_DAYS = 270;

/** Quiz : partie classée abandonnée, supprimée 7 jours après son expiration (réponses comprises). */
export const QUIZ_OPEN_RUN_RETENTION_DAYS = 7;

/**
 * Quiz : partie classée terminée, supprimée après 30 jours, sauf la meilleure de chaque joueur à
 * chaque niveau, gardée tant qu'elle compte au classement (douze mois).
 */
export const QUIZ_RUN_RETENTION_DAYS = 30;
/**
 * Liens de vérification et de changement d'adresse e-mail : gardés 24 h après leur usage ou leur
 * expiration, pour répondre « déjà confirmée » à un lien ouvert deux fois et compter les envois.
 */
export const EMAIL_LINK_GRACE_HOURS = 24;

/** Liens de garde : effacés avec leurs mots et leurs coches 90 jours après la fin de la garde. */
export const CARE_SHARE_RETENTION_DAYS = 90;

/** Seuil d'inactivité au-delà duquel un COMPTE est signalé (aucune suppression automatique). */
export const INACTIVE_ACCOUNT_MONTHS = 36;

export interface MaintenanceCutoffs {
  /** Jetons de réinitialisation de mot de passe : expirés (< now). */
  oneTimeTokensExpiredBefore: Date;
  /** Liens de vérification et de changement d'adresse : expirés ou utilisés avant cette date. */
  emailLinksBefore: Date;
  /** Refresh tokens expirés ou révoqués avant cette date. */
  refreshTokensBefore: Date;
  /** `NotificationEvent.scheduledAt` antérieur à cette date. */
  notificationEventsBefore: Date;
  /** Journal de modération et signalements traités antérieurs à cette date. */
  moderationBefore: Date;
  /** Tentatives de téléversement communautaires antérieures à cette date (24 h). */
  uploadAttemptsBefore: Date;
  /** Activité de la communauté sans nouveauté depuis cette date. */
  communityNotificationsBefore: Date;
  /** Conversations privées sans message depuis cette date. */
  communityConversationsBefore: Date;
  /** Jetons de push natif dont le dernier enregistrement est antérieur à cette date. */
  deviceTokensBefore: Date;
  /** Liens de garde terminés avant cette date. */
  careSharesBefore: Date;
  /** Parties de quiz non terminées, expirées avant cette date. */
  quizOpenRunsBefore: Date;
  /** Parties de quiz terminées avant cette date, hors meilleur score encore classé. */
  quizRunsBefore: Date;
  /** Début de la fenêtre du classement du quiz. */
  quizRankingSince: Date;
}

/** Calcule les dates limites de purge pour un instant donné (fonction pure, testable). */
export function maintenanceCutoffs(now: Date): MaintenanceCutoffs {
  const t = now.getTime();
  return {
    oneTimeTokensExpiredBefore: new Date(t),
    emailLinksBefore: new Date(t - EMAIL_LINK_GRACE_HOURS * HOUR_MS),
    refreshTokensBefore: new Date(t - REFRESH_TOKEN_GRACE_DAYS * DAY_MS),
    notificationEventsBefore: new Date(
      t - NOTIFICATION_EVENT_RETENTION_DAYS * DAY_MS,
    ),
    moderationBefore: new Date(
      t - COMMUNITY_MODERATION_RETENTION_DAYS * DAY_MS,
    ),
    uploadAttemptsBefore: new Date(
      t - UPLOAD_ATTEMPT_RETENTION_HOURS * HOUR_MS,
    ),
    communityNotificationsBefore: new Date(
      t - ACTIVITY_RETENTION_DAYS * DAY_MS,
    ),
    communityConversationsBefore: new Date(t - MESSAGE_RETENTION_DAYS * DAY_MS),
    deviceTokensBefore: new Date(t - DEVICE_TOKEN_RETENTION_DAYS * DAY_MS),
    careSharesBefore: new Date(t - CARE_SHARE_RETENTION_DAYS * DAY_MS),
    quizOpenRunsBefore: new Date(t - QUIZ_OPEN_RUN_RETENTION_DAYS * DAY_MS),
    quizRunsBefore: new Date(t - QUIZ_RUN_RETENTION_DAYS * DAY_MS),
    quizRankingSince: new Date(t - RANKING_WINDOW_DAYS * DAY_MS),
  };
}
