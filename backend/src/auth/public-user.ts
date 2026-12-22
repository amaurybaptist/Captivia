import type { User } from '@prisma/client';
import { effectivePremium } from '../common/operators';
import { CURRENT_TERMS_VERSION, guestRetentionDays } from './auth.constants';

type UserRow = Pick<
  User,
  | 'id'
  | 'email'
  | 'isGuest'
  | 'locale'
  | 'timezone'
  | 'role'
  | 'isPremium'
  | 'emailVerifiedAt'
  | 'termsVersion'
  | 'createdAt'
> & { subscriptions?: { status: string; currentPeriodEnd: Date | null }[] };

/**
 * Profil renvoyé au client : le même après une connexion, une inscription, une conversion d'invité
 * et sur `GET /auth/me`. Deux listes de champs distinctes avaient fait disparaître `createdAt`.
 */
export function toPublicUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    isGuest: user.isGuest,
    locale: user.locale,
    timezone: user.timezone,
    role: user.role,
    isPremium: effectivePremium(user),
    emailVerified: user.emailVerifiedAt !== null,
    /** Les CGU ont changé depuis l'accord de ce compte (W2-03). Un invité n'a rien accepté encore. */
    termsOutdated: !user.isGuest && user.termsVersion !== CURRENT_TERMS_VERSION,
    createdAt: user.createdAt,
    /** Sans compte, le carnet est effacé après ce nombre de jours sans utilisation : à annoncer. */
    ...(user.isGuest ? { guestRetentionDays: guestRetentionDays() } : {}),
  };
}

export type PublicUser = ReturnType<typeof toPublicUser>;
