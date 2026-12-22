import { createHash, randomBytes } from 'node:crypto';
import { localDay, localDayBounds } from '../common/timezone';

/**
 * Lien de garde : un proche s'occupe des animaux, sans compte. Le jeton est un secret porteur ; seule
 * son empreinte est en base, et l'adresse le porte dans son fragment (`/garde#jeton`) : il n'arrive
 * donc ni dans les journaux du site, ni dans l'en-tête Referer.
 */
export const CARE_SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Durée d'une garde, jours compris. La base accepte 61 fois 24 h : le jour de 25 h du passage à
 * l'heure d'hiver tient dedans.
 */
export const MAX_SHARE_DAYS = 60;
/** Début au plus tard dans un an : au-delà, c'est une faute de frappe. */
export const MAX_SHARE_AHEAD_DAYS = 366;
/** Gardes en cours ou à venir par compte. */
export const MAX_OPEN_SHARES = 20;
export const MAX_SHARE_ANIMALS = 50;
/** Mots laissés depuis un même lien, par période de 24 h. */
export const MAX_NOTES_PER_DAY = 30;
/** Un e-mail au plus par garde sur cette durée ; les mots suivants attendent dans l'app. */
export const NOTE_MAIL_INTERVAL_MS = 30 * 60 * 1000;
/** Mots rendus au propriétaire et au gardien. */
export const NOTES_SHOWN = 50;

export type SharePhase = 'upcoming' | 'active' | 'ended' | 'revoked';

export interface SharePeriod {
  startsAt: Date;
  endsAt: Date;
  revokedAt: Date | null;
}

export function phaseOf(share: SharePeriod, now: Date): SharePhase {
  if (share.revokedAt) return 'revoked';
  if (share.endsAt.getTime() < now.getTime()) return 'ended';
  return share.startsAt.getTime() > now.getTime() ? 'upcoming' : 'active';
}

/** Jours choisis par la personne, dans son fuseau, vers les instants enregistrés. */
export function periodOf(startsOn: string, endsOn: string, timeZone: string) {
  return {
    startsAt: localDayBounds(startsOn, timeZone).start,
    endsAt: localDayBounds(endsOn, timeZone).end,
  };
}

export const daysOf = (share: SharePeriod, timeZone: string) => ({
  startsOn: localDay(share.startsAt, timeZone),
  endsOn: localDay(share.endsAt, timeZone),
});

export const newShareToken = () => randomBytes(32).toString('base64url');

export const hashShareToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');
