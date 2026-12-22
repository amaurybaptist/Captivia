import { BadRequestException } from '@nestjs/common';
import { PASSWORD_MAX_BYTES, normalizeEmail } from './auth.constants';

/** Codes d'erreur stables d'un mot de passe refusé (traduits par le client). */
export type PasswordIssue = 'PASSWORD_TOO_LONG' | 'WEAK_PASSWORD';

/**
 * Mots de passe d'au moins 10 caractères parmi les plus courants des fuites publiques, dans les six
 * langues de l'interface. Comparés sans casse et sans les chiffres ou signes ajoutés à la fin
 * (« Motdepasse123 » = « motdepasse »).
 */
const COMMON_BASES = new Set([
  'password',
  'passwords',
  'passw0rd',
  'p@ssword',
  'p@ssw0rd',
  'mypassword',
  'changeme',
  'letmein',
  'welcome',
  'iloveyou',
  'sunshine',
  'princess',
  'football',
  'baseball',
  'superman',
  'administrator',
  'qwerty',
  'qwertyuiop',
  'qwertzuiop',
  'azerty',
  'azertyuiop',
  'asdfghjkl',
  'qsdfghjklm',
  '1q2w3e4r5t',
  '1q2w3e4r5t6y',
  '1qaz2wsx3edc',
  'motdepasse',
  'monmotdepasse',
  'jetaime',
  'bonjour',
  'doudou',
  'loulou',
  'chouchou',
  'soleil',
  'passwort',
  'meinpasswort',
  'hallo',
  'schatz',
  'contraseña',
  'contrasena',
  'micontraseña',
  'teamo',
  'tequiero',
  'passwordmia',
  'lamiapassword',
  'tiamo',
  'ciaociao',
  'juventus',
  'palavrapasse',
  'minhasenha',
  'benfica',
  'captivia',
  'moncaptivia',
]);

/** Suites évidentes : « 1234567890 », « abcdefghij », à l'endroit ou à l'envers. */
const SEQUENCES = [
  '01234567890123456789',
  'abcdefghijklmnopqrstuvwxyz',
].flatMap((s) => [s, [...s].reverse().join('')]);

function isGuessable(password: string, email?: string | null): boolean {
  const value = password.toLowerCase();
  if (value.trim() === '' || new Set(value).size <= 2) return true;
  if (SEQUENCES.some((sequence) => sequence.includes(value))) return true;
  if (email) {
    const address = normalizeEmail(email);
    if (value === address || value === address.split('@')[0]) return true;
  }
  const base = value.replace(/[^\p{L}@]+$/u, '');
  return COMMON_BASES.has(value) || COMMON_BASES.has(base);
}

/** Motif de refus d'un NOUVEAU mot de passe, ou `null` s'il convient. */
export function passwordIssue(
  password: string,
  email?: string | null,
): PasswordIssue | null {
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
    return 'PASSWORD_TOO_LONG';
  }
  return isGuessable(password, email) ? 'WEAK_PASSWORD' : null;
}

const MESSAGES: Record<PasswordIssue, string> = {
  PASSWORD_TOO_LONG: `The password must not exceed ${PASSWORD_MAX_BYTES} bytes.`,
  WEAK_PASSWORD: 'This password is too easy to guess.',
};

/** Refuse (400, code stable) un nouveau mot de passe trop long pour bcrypt ou trop courant. */
export function assertNewPassword(
  password: string,
  email?: string | null,
): void {
  const code = passwordIssue(password, email);
  if (code) {
    throw new BadRequestException({
      statusCode: 400,
      code,
      message: MESSAGES[code],
    });
  }
}
