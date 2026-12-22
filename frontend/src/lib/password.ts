/**
 * Règle du mot de passe, vérifiée ici avant l'envoi et refaite par l'API (qui refuse en plus les mots
 * de passe trop courants, code `WEAK_PASSWORD`). La limite haute est en octets : au-delà de 72, bcrypt
 * ignorerait la suite sans le dire.
 */
import type { ErrorKeyMap } from './api-errors';
import { PASSWORD_MIN_LENGTH } from './config';

export const PASSWORD_MAX_BYTES = 72;

/** Clé i18n du refus, ou null si le mot de passe peut être envoyé. */
export function passwordIssue(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return 'auth.passwordMin';
  if (new Blob([password]).size > PASSWORD_MAX_BYTES) return 'auth.passwordTooLong';
  return null;
}

/** Codes renvoyés par l'API pour un nouveau mot de passe refusé. */
export const PASSWORD_ERROR_CODES: NonNullable<ErrorKeyMap['codes']> = {
  WEAK_PASSWORD: 'auth.passwordWeak',
  PASSWORD_TOO_LONG: 'auth.passwordTooLong',
};

export function isPasswordIssueCode(code: string | undefined): boolean {
  return code !== undefined && code in PASSWORD_ERROR_CODES;
}
