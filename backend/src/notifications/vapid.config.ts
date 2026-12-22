import { createECDH } from 'node:crypto';

/** Sujet VAPID par défaut (mailto: ou https:) si `VAPID_SUBJECT` est absent. */
export const DEFAULT_VAPID_SUBJECT = 'mailto:contact@captivia.net';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

/**
 * Lit la configuration VAPID depuis l'environnement. Renvoie null si l'une des deux clés est
 * absente (le push est alors désactivé). Générer les clés : `npm run vapid:generate`.
 */
export function readVapidConfig(
  env: NodeJS.ProcessEnv = process.env,
): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return {
    publicKey,
    privateKey,
    subject: env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT,
  };
}

/**
 * Ce qui éteint les notifications du navigateur alors que leur réglage est commencé, pour le
 * journal du démarrage ; null si rien n'est réglé, ou si tout est juste. Ne cite aucune valeur.
 */
export function vapidProblem(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey && !privateKey) return null;
  if (!publicKey) return 'VAPID_PUBLIC_KEY manque';
  if (!privateKey) return 'VAPID_PRIVATE_KEY manque';
  const subject = env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT;
  if (!/^(mailto:|https:\/\/)/.test(subject)) {
    return 'VAPID_SUBJECT doit commencer par mailto: ou https://';
  }
  try {
    const pair = createECDH('prime256v1');
    pair.setPrivateKey(Buffer.from(privateKey, 'base64url'));
    if (pair.getPublicKey().toString('base64url') === publicKey) return null;
  } catch {
    // Clé privée illisible : même remède qu'une paire dépareillée.
  }
  return 'les deux clés VAPID ne vont pas ensemble (npm run vapid:generate)';
}
