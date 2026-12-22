import { readFcmConfig } from '../notifications/fcm.config';
import { readVapidConfig } from '../notifications/vapid.config';

export interface FeatureStatus {
  id: string;
  /** Nom lisible dans le journal. */
  label: string;
  enabled: boolean;
  /** Variables à renseigner pour l'activer ; jamais leur valeur. */
  variables: string[];
}

/**
 * Fonctions facultatives, activées par leur configuration. Une variable oubliée chez
 * l'hébergeur les éteint sans erreur : ce relevé la rend visible au démarrage et dans
 * `GET /health/diagnostics`.
 */
export function readFeatureStatus(
  env: NodeJS.ProcessEnv = process.env,
): FeatureStatus[] {
  const set = (name: string) => Boolean(env[name]?.trim());
  return [
    {
      id: 'mail',
      label: 'e-mails (mot de passe, vérification, rappels)',
      enabled: set('MAIL_HOST'),
      variables: ['MAIL_HOST', 'MAIL_USER', 'MAIL_PASS', 'MAIL_FROM'],
    },
    {
      id: 'reminders',
      label: 'rappels de soins planifiés',
      enabled:
        env.REMINDERS_ENABLED !== 'false' &&
        env.NOTIFICATIONS_SCHEDULER_ENABLED !== 'false',
      variables: ['REMINDERS_ENABLED', 'NOTIFICATIONS_SCHEDULER_ENABLED'],
    },
    {
      id: 'web-push',
      label: 'notifications du navigateur',
      enabled: readVapidConfig(env) !== null,
      variables: ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'],
    },
    {
      id: 'native-push',
      label: 'notifications de l’app mobile',
      enabled: readFcmConfig(env).config !== null,
      variables: ['FCM_SERVICE_ACCOUNT_JSON'],
    },
    {
      id: 'error-tracking',
      label: 'suivi des erreurs',
      enabled: set('SENTRY_DSN'),
      variables: ['SENTRY_DSN'],
    },
    {
      id: 'community',
      label: 'communauté',
      enabled: env.COMMUNITY_ENABLED === 'true',
      variables: ['COMMUNITY_ENABLED', 'MEDIA_DRIVER'],
    },
    {
      id: 'in-app-purchases',
      label: 'achats intégrés',
      enabled: env.IAP_ENABLED === 'true',
      variables: ['IAP_ENABLED', 'REVENUECAT_WEBHOOK_SECRET'],
    },
    {
      id: 'cites-data',
      label: 'statuts CITES (Species+)',
      enabled: set('SPECIESPLUS_API_TOKEN'),
      variables: ['SPECIESPLUS_API_TOKEN'],
    },
  ];
}

/** Ligne de journal au démarrage, ou null si tout est actif. */
export function describeDisabledFeatures(
  features: FeatureStatus[],
): string | null {
  const disabled = features.filter((feature) => !feature.enabled);
  if (disabled.length === 0) return null;
  return `Fonctions désactivées : ${disabled
    .map((feature) => `${feature.label} [${feature.variables.join(', ')}]`)
    .join(' ; ')}.`;
}
