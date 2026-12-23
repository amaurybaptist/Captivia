/**
 * Connexion depuis une session sans compte : que devient l'animal suivi sans compte ?
 *
 * Il est rattaché au compte AVANT que la session de l'appareil ne change. S'il n'y a plus de place, rien
 * n'a bougé et la personne choisit ; si l'API ne répond pas, le jeton de l'invité est mis de côté.
 */
import { ApiError } from './api';
import { ANIMAL_LIMIT_CODE, claimGuest, GUEST_SESSION_INVALID_CODE, type ClaimedAnimal } from './guest';
import { readStorage, REFRESH_TOKEN_KEY, USER_KEY } from './session';

export type GuestHandover =
  /** Aucun animal à rattacher : la connexion suit son cours. */
  | { kind: 'none' }
  | { kind: 'claimed'; animals: ClaimedAnimal[] }
  /** La formule du compte n'a plus de place. */
  | { kind: 'full'; guestRefreshToken: string }
  /** Rattachement impossible pour l'instant : à refaire depuis Paramètres, Compte. */
  | { kind: 'postponed'; guestRefreshToken: string };

export async function handOverGuest(accountToken: string): Promise<GuestHandover> {
  const guestRefreshToken = readStorage(REFRESH_TOKEN_KEY);
  if (!guestRefreshToken) return { kind: 'none' };
  try {
    const animals = await claimGuest(accountToken, guestRefreshToken);
    return animals.length > 0 ? { kind: 'claimed', animals } : { kind: 'none' };
  } catch (err) {
    if (err instanceof ApiError && err.code === ANIMAL_LIMIT_CODE) return { kind: 'full', guestRefreshToken };
    if (err instanceof ApiError && err.code === GUEST_SESSION_INVALID_CODE) return { kind: 'none' };
    return { kind: 'postponed', guestRefreshToken };
  }
}

/**
 * Jeton à garder pour l'invité `guestId`. Sa session a pu être renouvelée pendant que la personne
 * choisissait : le jeton lu plus tôt passerait alors pour volé, et l'animal serait perdu.
 */
export function latestGuestToken(guestId: string | undefined, known: string): string {
  try {
    const stored = JSON.parse(readStorage(USER_KEY) ?? 'null') as { id?: unknown } | null;
    if (guestId && stored?.id === guestId) return readStorage(REFRESH_TOKEN_KEY) ?? known;
  } catch {
    // profil illisible : le jeton connu reste le meilleur
  }
  return known;
}
