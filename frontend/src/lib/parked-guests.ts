/**
 * Sessions sans compte mises de côté sur cet appareil : la personne s'est connectée à un compte qui
 * n'a plus de place pour l'animal suivi sans compte. Rien n'est perdu : le jeton de l'invité est gardé
 * ici, et l'animal pourra être rattaché (ou la session reprise) depuis Paramètres, Compte.
 *
 * Une liste : on peut avoir essayé deux fois. Chaque entrée expire quand l'API efface l'invité inactif.
 */
import { readStorage, removeStorage, writeStorage } from './session';

export const PARKED_GUESTS_KEY = 'parkedGuests';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Repli si le profil en cache est antérieur à `guestRetentionDays` (défaut de l'API). */
export const DEFAULT_GUEST_RETENTION_DAYS = 90;

export interface ParkedGuest {
  refreshToken: string;
  animalName: string | null;
  /** Date ISO à laquelle l'API efface ses données, faute d'utilisation. */
  expiresAt: string;
}

export function readParkedGuests(now = Date.now()): ParkedGuest[] {
  try {
    const list = JSON.parse(readStorage(PARKED_GUESTS_KEY) ?? '[]') as unknown;
    if (!Array.isArray(list)) return [];
    return (list as Partial<ParkedGuest>[])
      .filter(
        (g): g is ParkedGuest =>
          typeof g?.refreshToken === 'string' && typeof g.expiresAt === 'string' && Date.parse(g.expiresAt) > now,
      )
      .map((g) => ({ ...g, animalName: typeof g.animalName === 'string' ? g.animalName : null }));
  } catch {
    return [];
  }
}

/** Émis dans cet onglet quand la liste change (`storage` ne prévient que les autres). */
export const PARKED_GUESTS_EVENT = 'captivia:parked-guests';

function write(list: ParkedGuest[]): void {
  if (list.length === 0) removeStorage(PARKED_GUESTS_KEY);
  else writeStorage(PARKED_GUESTS_KEY, JSON.stringify(list));
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PARKED_GUESTS_EVENT));
}

export function parkGuest(refreshToken: string, animalName: string | null, retentionDays?: number, now = Date.now()): void {
  const expiresAt = new Date(now + (retentionDays ?? DEFAULT_GUEST_RETENTION_DAYS) * DAY_MS).toISOString();
  write([...readParkedGuests(now).filter((g) => g.refreshToken !== refreshToken), { refreshToken, animalName, expiresAt }]);
}

export function forgetParkedGuest(refreshToken: string): void {
  write(readParkedGuests().filter((g) => g.refreshToken !== refreshToken));
}
