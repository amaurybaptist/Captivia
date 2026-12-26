/**
 * Mode invité (« Essayer sans compte ») : session sans e-mail ni mot de passe.
 *
 * - `POST /auth/guest` crée un invité et renvoie la même paire de jetons qu'une connexion
 *   (access token + refresh token rotatif) : la session suit ensuite les mécanismes habituels
 *   (`tokenStorage`, rafraîchissement de lib/session.ts).
 * - `POST /auth/upgrade` convertit l'invité en compte (même utilisateur, données conservées) et
 *   renvoie une nouvelle paire de jetons.
 * - `POST /auth/claim-guest` rattache l'animal de l'invité à un compte qui existe déjà.
 * - Les actions réservées aux comptes répondent 403 `{ code: 'GUEST_ACCOUNT', action }`.
 */
import { ApiError, BACKEND_UNAVAILABLE_MESSAGE, isBackendUnavailable, request, waitForApi } from './api';
import { API_URL } from './config';
import { deviceTimeZone } from './device';

export const GUEST_ACCOUNT_CODE = 'GUEST_ACCOUNT';
export const ANIMAL_LIMIT_CODE = 'ANIMAL_LIMIT';

/** Page de création de compte depuis une session invité (sans perte de données). */
export const GUEST_UPGRADE_PATH = '/sauvegarder';

/** Profil renvoyé par /auth/guest, /auth/upgrade, /auth/login… */
export interface SessionUser {
  id: string;
  email: string | null;
  isGuest?: boolean;
  locale: string;
  isPremium: boolean;
  emailVerified?: boolean;
  timezone?: string | null;
  termsOutdated?: boolean;
  guestRetentionDays?: number;
  role?: 'USER' | 'OPERATOR';
  createdAt?: string;
}

export interface AuthPayload {
  accessToken: string;
  refreshToken?: string;
  user: SessionUser;
}

export interface UpgradeGuestInput {
  email: string;
  password: string;
  locale?: string;
  acceptTerms: boolean;
  ageConfirmed: boolean;
}

/** Vrai pour une session invité. */
export function isGuestUser(user: { isGuest?: boolean } | null | undefined): boolean {
  return user?.isGuest === true;
}

/** Vrai si l'erreur est un refus « réservé aux comptes » (403 GUEST_ACCOUNT). */
export function isGuestAccountError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403 && err.code === GUEST_ACCOUNT_CODE;
}

/** Même client que le reste du site : délai, renouvellement du jeton, code et durée d'attente de l'API. */
async function post<T>(path: string, body: unknown, token?: string): Promise<T> {
  try {
    return await request<T>(`${API_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof ApiError || isBackendUnavailable(err)) throw err;
    throw new ApiError(0, 'network');
  }
}

function checked(payload: Partial<AuthPayload>): AuthPayload {
  if (typeof payload?.accessToken !== 'string' || !payload.user) {
    throw new ApiError(0, 'Invalid auth response');
  }
  return payload as AuthPayload;
}

let guestRequest: Promise<AuthPayload> | null = null;

/**
 * Ouvre une session invité. 429 = trop de créations depuis ce réseau.
 *
 * La demande n'est envoyée qu'à une API réveillée (une demande abandonnée pendant son réveil serait
 * tout de même traitée, et la reprise ouvrirait un second invité) ; deux boutons touchés pendant
 * l'attente partagent la même session.
 */
export function startGuestSession(locale?: string): Promise<AuthPayload> {
  guestRequest ??= (async () => {
    if (!(await waitForApi())) throw new Error(BACKEND_UNAVAILABLE_MESSAGE);
    return checked(await post('/auth/guest', { ...(locale ? { locale } : {}), timezone: deviceTimeZone() }));
  })().finally(() => {
    guestRequest = null;
  });
  return guestRequest;
}

/** Convertit la session invité en compte. 409 = adresse déjà utilisée (voir `claimGuest`). */
export async function upgradeGuestAccount(token: string, input: UpgradeGuestInput): Promise<AuthPayload> {
  return checked(await post('/auth/upgrade', { ...input, timezone: deviceTimeZone() }, token));
}

export const GUEST_SESSION_INVALID_CODE = 'GUEST_SESSION_INVALID';

export interface ClaimedAnimal {
  id: string;
  name: string;
}

/**
 * Rattache l'animal d'une session sans compte au compte de `accountToken`. 403 `ANIMAL_LIMIT` : le
 * compte n'a plus de place, rien n'a bougé. 400 `GUEST_SESSION_INVALID` : session déjà rattachée ou
 * expirée. `logoutOn401: false` : le compte n'est pas encore la session de l'appareil.
 */
export async function claimGuest(accountToken: string, guestRefreshToken: string): Promise<ClaimedAnimal[]> {
  const { animals } = await request<{ animals?: ClaimedAnimal[] }>(
    `${API_URL}/auth/claim-guest`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accountToken}` },
      body: JSON.stringify({ guestRefreshToken }),
    },
    { logoutOn401: false },
  );
  return Array.isArray(animals) ? animals : [];
}

/** Rouvre une session sans compte mise de côté (rotation du jeton gardé, puis profil). */
export async function resumeGuestSession(guestRefreshToken: string): Promise<AuthPayload> {
  const pair = await post<{ accessToken: string; refreshToken: string }>('/auth/refresh', {
    refreshToken: guestRefreshToken,
  });
  const user = await request<SessionUser>(
    `${API_URL}/auth/me`,
    { headers: { Authorization: `Bearer ${pair.accessToken}` } },
    { logoutOn401: false },
  );
  return checked({ ...pair, user });
}

const BANNER_DISMISSED_KEY = 'captivia.guestBannerDismissedAt';
/** Le bandeau « Sauvegardez vos données » masqué réapparaît après 7 jours. */
const BANNER_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

export function isGuestBannerSnoozed(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(BANNER_DISMISSED_KEY));
    return Number.isFinite(at) && at > 0 && now - at < BANNER_SNOOZE_MS;
  } catch {
    return false;
  }
}

export function snoozeGuestBanner(now = Date.now()): void {
  try {
    localStorage.setItem(BANNER_DISMISSED_KEY, String(now));
  } catch {
    // stockage indisponible : le bandeau reviendra au prochain chargement
  }
}
