import { readAutomationConfig } from '../automation/automation.config';
import { readFcmConfig } from '../notifications/fcm.config';
import { readVapidConfig, vapidProblem } from '../notifications/vapid.config';

export interface FeatureStatus {
  id: string;
  /** Nom lisible dans le journal. */
  label: string;
  enabled: boolean;
  /** Variables à renseigner pour l'activer ; jamais leur valeur. */
  variables: string[];
  /** Réglage commencé mais incomplet ou faux : ce qu'il faut corriger. */
  problem: string | null;
}

function mailProblem(set: (name: string) => boolean): string | null {
  if (!['MAIL_HOST', 'MAIL_USER', 'MAIL_PASS', 'MAIL_FROM'].some(set)) {
    return null;
  }
  const missing: string[] = [];
  if (!set('MAIL_HOST')) missing.push('MAIL_HOST manque');
  if (set('MAIL_USER') && !set('MAIL_PASS')) missing.push('MAIL_PASS manque');
  if (set('MAIL_PASS') && !set('MAIL_USER')) missing.push('MAIL_USER manque');
  if (!set('MAIL_FROM')) {
    missing.push('MAIL_FROM manque, les rappels par e-mail ne partent pas');
  }
  return missing.join(', ') || null;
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
  const vapid = vapidProblem(env);
  const features: (Omit<FeatureStatus, 'problem'> & {
    problem?: string | null;
  })[] = [
    {
      id: 'mail',
      label: 'e-mails (mot de passe, vérification, rappels)',
      enabled: set('MAIL_HOST'),
      variables: ['MAIL_HOST', 'MAIL_USER', 'MAIL_PASS', 'MAIL_FROM'],
      problem: mailProblem(set),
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
      id: 'external-automation',
      label: 'réveil externe des rappels et de la maintenance',
      enabled: readAutomationConfig(env) !== null,
      variables: [
        'AUTOMATION_ENABLED',
        'AUTOMATION_SECRET',
        'SCHEDULER_SECRET',
        'SCHEDULER_URL',
      ],
      problem:
        env.AUTOMATION_ENABLED === 'true' && !readAutomationConfig(env)
          ? 'Configuration du réveil externe incomplète ou invalide'
          : null,
    },
    {
      id: 'web-push',
      label: 'notifications du navigateur',
      enabled: readVapidConfig(env) !== null && vapid === null,
      variables: ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'],
      problem: vapid,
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
  return features.map((feature) => ({
    ...feature,
    problem: feature.problem ?? null,
  }));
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

/** Ligne de journal des réglages commencés mais incomplets, ou null s'il n'y en a pas. */
export function describeSettingsProblems(
  features: FeatureStatus[],
): string | null {
  const wrong = features.filter((feature) => feature.problem);
  if (wrong.length === 0) return null;
  return `Réglages à corriger : ${wrong
    .map((feature) => `${feature.label} : ${feature.problem}`)
    .join(' ; ')}.`;
}
