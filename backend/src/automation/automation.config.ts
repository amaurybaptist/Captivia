import { createHash, timingSafeEqual } from 'node:crypto';

export interface AutomationConfig {
  tickSecret: string;
  registrationSecret: string;
  registrationUrl: URL;
}

const secretIsValid = (secret: string | undefined): secret is string =>
  typeof secret === 'string' && /^[A-Za-z0-9_-]{32,256}$/.test(secret);

/** Opt-in strict, sans dépendance au réseau lors du démarrage. Aucun secret n'est journalisé. */
export function readAutomationConfig(
  env: NodeJS.ProcessEnv = process.env,
): AutomationConfig | null {
  if (env.AUTOMATION_ENABLED !== 'true') return null;
  const tickSecret = env.AUTOMATION_SECRET;
  const registrationSecret = env.SCHEDULER_SECRET;
  if (
    !secretIsValid(tickSecret) ||
    !secretIsValid(registrationSecret) ||
    tickSecret === registrationSecret ||
    tickSecret === env.JWT_SECRET ||
    registrationSecret === env.JWT_SECRET
  ) {
    return null;
  }
  try {
    const url = new URL(env.SCHEDULER_URL ?? '');
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== '/schedule' ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return { tickSecret, registrationSecret, registrationUrl: url };
  } catch {
    return null;
  }
}

/** Comparaison de deux condensats de longueur constante, même si le jeton reçu est incorrect. */
export function isAutomationAuthorized(
  authorization: string | undefined,
  secret: string,
): boolean {
  if (typeof authorization !== 'string' || authorization.length > 300)
    return false;
  const expected = createHash('sha256').update(`Bearer ${secret}`).digest();
  const actual = createHash('sha256').update(authorization).digest();
  return timingSafeEqual(expected, actual);
}
