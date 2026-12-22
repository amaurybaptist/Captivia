import * as crypto from 'crypto';

/** Token opaque : 32 octets aléatoires en hexadécimal (64 caractères). */
export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/** Empreinte stockée en base (refresh tokens, liens d'e-mail) : jamais le token en clair. */
export function hashOpaqueToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}
