'use client';

import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { API_URL } from '@/lib/config';
import { isNative, tokenStorage } from '@/lib/platform';
import { ApiError, api } from '@/lib/api';
import {
  REFRESH_TOKEN_KEY,
  TOKEN_KEY,
  TOKEN_REFRESHED_EVENT,
  USER_KEY,
  isJwtExpired,
  isOtherAccount,
  jwtSubject,
  readStorage,
  refreshAccessToken,
  removeStorage,
  writeStorage,
} from '@/lib/session';
import { forgetPersonalEntries } from '@/lib/device-data';
import { setFlash } from '@/lib/flash';
import { hardRestart } from '@/lib/hard-navigate';
import { forgetLeftovers, forgetOfflineData } from '@/lib/offline/reads';
import { DEFAULT_GUEST_RETENTION_DAYS, PARKED_GUESTS_KEY, parkGuest } from '@/lib/parked-guests';
import { closeNotifications } from '@/lib/service-worker';
import { clearSessionEnd, noteSessionEnd, type SessionEnd } from '@/lib/session-end';
import { releaseForeignSubscription, unsubscribeFromPush } from '@/lib/web-push';
import { PUSH_TOKEN_KEY, currentNativePushToken, unregisterNativePush } from '@/lib/native-push';

export interface User {
  id: string;
  /** null pour un invité (mode « Essayer sans compte », cf. `isGuest`). */
  email: string | null;
  /**
   * Mode invité : session sans e-mail ni mot de passe (POST /auth/guest), mêmes jetons que les
   * comptes. Perdre cette session = perdre l'accès aux données : jamais de déconnexion implicite.
   */
  isGuest?: boolean;
  locale: string;
  isPremium: boolean;
  role?: 'USER' | 'OPERATOR';
  /** W2-04 : adresse e-mail vérifiée (absent dans les anciens caches = inconnu). */
  emailVerified?: boolean;
  /** Fuseau IANA enregistré (heure des rappels et des e-mails). */
  timezone?: string | null;
  /** Conditions modifiées depuis la dernière acceptation (information, jamais un blocage). */
  termsOutdated?: boolean;
  /** Invité : jours sans utilisation après lesquels l'API efface le carnet. */
  guestRetentionDays?: number;
  createdAt?: string;
}

interface LoginOptions {
  /** Le sort de la session invité en cours est réglé (animal rattaché, session mise de côté). */
  guestSettled?: boolean;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  /** `refreshToken` : jeton opaque rotatif renvoyé par login / register (W1-01). */
  login: (token: string, user: User, refreshToken?: string, options?: LoginOptions) => void;
  /** Remplace le jeton de session (ex. nouvelle paire après changement de mot de passe). */
  updateToken: (token: string, refreshToken?: string) => void;
  /** Déconnecte cet appareil (révoque le refresh token côté serveur, sans attendre). */
  logout: () => void;
  /** « Se déconnecter de tous les appareils » : révoque toutes les sessions puis vide la session locale. */
  logoutAll: () => Promise<void>;
  isLoading: boolean;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
  /** Profil renvoyé par l'API après une modification : en mémoire et dans le stockage. */
  saveUser: (user: User) => void;
  /**
   * Relit le profil (`GET /auth/me`) et met la session à jour (ex. Premium activé par le webhook
   * d'achat intégré). Null si aucune session ou en cas d'échec ; jamais de déconnexion ici.
   */
  reloadUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function clearStoredSession() {
  removeStorage(TOKEN_KEY);
  removeStorage(REFRESH_TOKEN_KEY);
  removeStorage(USER_KEY);
  // Après le retrait du jeton : une réponse encore en route ne peut plus rien réécrire.
  forgetPersonalEntries();
  void forgetOfflineData();
  void closeNotifications();
  // W6-07 : session terminée sans passer par `logout()` (401 / `auth:logout`, session révoquée au
  // lancement…) : le jeton de push de l'appareil, encore connu, est invalidé auprès de FCM / APNs
  // (le serveur, injoignable avec cette session, le purgera sur UNREGISTERED). Après `logout()`,
  // le jeton est déjà oublié : rien à refaire.
  if (isNative() && currentNativePushToken()) void unregisterNativePush(null).catch(() => undefined);
}

/**
 * Révocation serveur best effort du refresh token (n'échoue jamais, ne bloque pas l'UI). Dans
 * l'app, le jeton de push natif de l'appareil est retiré du compte dans la même requête (W6-07).
 */
function revokeRefreshToken(refreshToken: string | null, deviceToken: string | null = null) {
  if (!refreshToken) return;
  try {
    void fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(deviceToken ? { refreshToken, deviceToken } : { refreshToken }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // ignoré
  }
}

/**
 * Attente du renouvellement de session au lancement avant d'ouvrir l'app sur les données gardées :
 * l'API peut mettre longtemps à répondre, et le jeton d'accès, court, est presque toujours expiré.
 */
const SLOW_LAUNCH_MS = 3_000;

function parseStoredUser(raw: string): User | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as User;
    }
  } catch {
    // JSON corrompu : purgé par l'appelant
  }
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  /** 0 : stockage natif pas encore lu ; augmente si une session arrive après le délai de garde. */
  const [nativeHydration, setNativeHydration] = useState(0);

  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  /** `reason` : session terminée sans que cet onglet l'ait demandé (affiché à l'écran de connexion). */
  const clearSession = useCallback((reason?: SessionEnd['reason']) => {
    if (reason) noteSessionEnd(reason, userRef.current ?? parseStoredUser(readStorage(USER_KEY) ?? ''));
    setToken(null);
    setUser(null);
    clearStoredSession();
  }, []);

  const refreshProfile = useCallback(
    async (initialToken: string, allowRefresh = true): Promise<void> => {
      try {
        let storedToken = initialToken;
        const fetchMe = (t: string) =>
          fetch(`${API_URL}/auth/me`, { cache: 'no-store', headers: { Authorization: `Bearer ${t}` } });
        let res = await fetchMe(storedToken);
        // W1-01 : access token expiré → une tentative de rafraîchissement avant de déconnecter.
        // Un jeton repris d'un autre onglet (`reused`) puis refusé déclenche un vrai refresh, une fois.
        let force = false;
        for (let attempt = 0; attempt < 2; attempt++) {
          if (res.status !== 401 || !allowRefresh || !readStorage(REFRESH_TOKEN_KEY)) break;
          const refreshed = await refreshAccessToken(storedToken, { force });
          if (!refreshed.ok && !refreshed.revoked) return;
          if (!refreshed.ok) break;
          storedToken = refreshed.accessToken;
          setToken(storedToken);
          res = await fetchMe(storedToken);
          if (!refreshed.reused) break;
          force = true;
        }
        // Session révoquée / expirée côté serveur. Surtout pas sur 403 ni sur erreur réseau.
        if (res.status === 401) {
          if (readStorage(TOKEN_KEY) === storedToken || readStorage(TOKEN_KEY) === initialToken) {
            clearSession('ended');
          }
          return;
        }
        if (res.ok) {
          const freshUser = await res.json();
          // Ignore une réponse tardive si la session a changé entre-temps (logout / autre compte).
          if (readStorage(TOKEN_KEY) !== storedToken) return;
          setUser(freshUser);
          writeStorage(USER_KEY, JSON.stringify(freshUser));
        }
      } catch {
        // Silently fail — cached user data still valid
      }
    },
    [clearSession],
  );

  useEffect(() => {
    // Natif : la session persistée (Preferences) est recopiée dans localStorage avant la lecture.
    if (isNative() && nativeHydration === 0) {
      let cancelled = false;
      const reread = () => {
        if (!cancelled) setNativeHydration((n) => n + 1);
      };
      void tokenStorage
        .hydrate([TOKEN_KEY, REFRESH_TOKEN_KEY, USER_KEY, PUSH_TOKEN_KEY, PARKED_GUESTS_KEY], () => {
          // Session retrouvée en retard : l'écran attend sa restauration au lieu de proposer un essai.
          setIsLoading(true);
          setNativeHydration((n) => n + 1);
        })
        .finally(reread);
      return () => {
        cancelled = true;
      };
    }

    const storedToken = readStorage(TOKEN_KEY);
    const storedUserRaw = readStorage(USER_KEY);

    if (storedToken && storedUserRaw) {
      const storedUser = parseStoredUser(storedUserRaw);
      if (!storedUser) {
        // Cache utilisateur corrompu : on repart d'une session propre.
        clearStoredSession();
      } else if (isJwtExpired(storedToken)) {
        if (!readStorage(REFRESH_TOKEN_KEY)) {
          noteSessionEnd('ended', storedUser);
          clearStoredSession();
        } else {
          // W1-01 : access token expiré mais refresh token présent → rotation avant de restaurer.
          let cancelled = false;
          // API lente ou en veille : l'app s'ouvre sur ce que l'appareil a gardé, le renouvellement finit derrière.
          const slow = setTimeout(() => {
            if (cancelled || readStorage(TOKEN_KEY) !== storedToken) return;
            setToken(storedToken);
            setUser(storedUser);
            setIsLoading(false);
          }, SLOW_LAUNCH_MS);
          void refreshAccessToken(storedToken)
            .then((refreshed) => {
              if (cancelled) return;
              // Session changée depuis (déconnexion, autre compte) : le résultat concerne l'ancienne.
              if (parseStoredUser(readStorage(USER_KEY) ?? '')?.id !== storedUser.id) return;
              void forgetOfflineData(storedUser.id);
              if (refreshed.ok) {
                setToken(refreshed.accessToken);
                setUser(storedUser);
                void refreshProfile(refreshed.accessToken, false);
              } else if (refreshed.revoked) {
                clearSession('ended');
              } else {
                // Backend injoignable : on garde la session, les appels réessaieront.
                setToken(storedToken);
                setUser(storedUser);
              }
            })
            .finally(() => {
              clearTimeout(slow);
              if (!cancelled) setIsLoading(false);
            });
          return () => {
            cancelled = true;
            clearTimeout(slow);
          };
        }
      } else {
        void forgetOfflineData(storedUser.id);
        // Hydratation depuis localStorage : uniquement après le montage (indisponible côté serveur,
        // un initialiseur d'état provoquerait un écart d'hydratation SSR/client).
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setToken(storedToken);
        setUser(storedUser);
        refreshProfile(storedToken);
      }
    } else if (storedToken || storedUserRaw) {
      // Session incomplète (l'un sans l'autre) : inutilisable.
      clearStoredSession();
    } else {
      // Natif : une session lue en retard garde ses copies.
      void tokenStorage.settled().then(() => {
        if (!readStorage(TOKEN_KEY)) return forgetLeftovers();
      });
    }

    setIsLoading(false);
  }, [clearSession, refreshProfile, nativeHydration]);

  useEffect(() => {
    // Émis par lib/api.ts sur une réponse 401 authentifiée (jamais sur 403).
    const onLogout = () => clearSession('ended');
    window.addEventListener('auth:logout', onLogout);
    return () => window.removeEventListener('auth:logout', onLogout);
  }, [clearSession]);

  useEffect(() => {
    // Émis par lib/session.ts après une rotation réussie : le nouveau jeton remplace l'ancien.
    const onRefreshed = (event: Event) => {
      const accessToken = (event as CustomEvent<{ accessToken?: string }>).detail?.accessToken;
      if (typeof accessToken === 'string') setToken(accessToken);
    };
    window.addEventListener(TOKEN_REFRESHED_EVENT, onRefreshed);
    return () => window.removeEventListener(TOKEN_REFRESHED_EVENT, onRefreshed);
  }, []);

  const userId = user?.id ?? null;
  useEffect(() => {
    // Session changée ailleurs : rotation (nouveau jeton), déconnexion (clé vidée) ou autre compte.
    const adopt = (next: string | null, explain = true) => {
      if (!next) {
        if (explain) noteSessionEnd('ended', userRef.current);
        setToken(null);
        setUser(null);
        // Une réponse reçue ici pendant la déconnexion a pu être écrite après l'effacement.
        void forgetOfflineData();
        return;
      }
      const owner = jwtSubject(next);
      if (userId && owner && owner !== userId) {
        // Rien de l'ancien compte ne doit rester à l'écran ni en mémoire : l'onglet repart de zéro.
        setFlash({ key: 'account.switchedElsewhere', tone: 'info', to: '/mes-animaux' });
        hardRestart();
        return;
      }
      setToken(next);
      const stored = parseStoredUser(readStorage(USER_KEY) ?? '');
      if (stored && (!owner || stored.id === owner)) setUser(stored);
    };
    // Synchronisation entre onglets, jeton et compte : le jeton est écrit en premier, le compte peut
    // n'être lisible qu'à l'événement suivant. `storage` n'est jamais émis dans l'onglet qui a écrit.
    const onStorage = (event: StorageEvent) => {
      // `key === null` : localStorage.clear() dans un autre onglet.
      if (event.key !== null && event.key !== TOKEN_KEY && event.key !== USER_KEY) return;
      adopt(event.key === null ? null : event.key === TOKEN_KEY ? event.newValue : readStorage(TOKEN_KEY));
    };
    // Bouton « Précédent » : le navigateur peut rendre la page telle qu'elle était avant la déconnexion.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && userId) adopt(readStorage(TOKEN_KEY), false);
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [userId]);

  const reloadUser = useCallback(async (): Promise<User | null> => {
    const current = readStorage(TOKEN_KEY);
    if (!current) return null;
    try {
      const fresh = (await api.getProfile(current)) as User | null;
      if (!fresh || typeof fresh !== 'object' || typeof fresh.id !== 'string') return null;
      // Session changée entre-temps (déconnexion, autre compte) : la réponse est ignorée.
      const stored = parseStoredUser(readStorage(USER_KEY) ?? '');
      if (!readStorage(TOKEN_KEY) || (stored && stored.id !== fresh.id)) return null;
      setUser(fresh);
      writeStorage(USER_KEY, JSON.stringify(fresh));
      return fresh;
    } catch {
      return null;
    }
  }, []);

  const saveUser = useCallback((next: User) => {
    const stored = parseStoredUser(readStorage(USER_KEY) ?? '');
    // Réponse arrivée après une déconnexion ou pour un autre compte : ignorée.
    if (!stored || stored.id !== next.id) return;
    setUser(next);
    writeStorage(USER_KEY, JSON.stringify(next));
  }, []);

  const login = (newToken: string, newUser: User, newRefreshToken?: string, options: LoginOptions = {}) => {
    // Connexion par-dessus une session ouverte (invité qui retrouve son compte, autre compte).
    const previousToken = readStorage(TOKEN_KEY);
    const previousUser = parseStoredUser(readStorage(USER_KEY) ?? '');
    const previousRefresh = readStorage(REFRESH_TOKEN_KEY);
    // Le jeton d'un invité est le seul accès à son carnet : jamais écrasé sans être gardé.
    if (!options.guestSettled && previousUser?.isGuest && previousUser.id !== newUser.id && previousRefresh) {
      parkGuest(previousRefresh, null, previousUser.guestRetentionDays ?? DEFAULT_GUEST_RETENTION_DAYS);
    }
    clearSessionEnd();
    if (previousToken && isOtherAccount(newToken, previousToken)) {
      // D'abord : si le stockage est plein, l'ancienne session ne doit pas rouvrir au lancement suivant.
      for (const key of [REFRESH_TOKEN_KEY, USER_KEY]) removeStorage(key);
      forgetPersonalEntries();
      // Avant de changer de jeton : pages lues par l'autre compte comprises.
      void forgetOfflineData();
      void closeNotifications();
    }
    setToken(newToken);
    setUser(newUser);
    // Le jeton en dernier : c'est lui qui prévient les autres onglets, qui lisent alors le profil.
    writeStorage(USER_KEY, JSON.stringify(newUser));
    if (newRefreshToken) writeStorage(REFRESH_TOKEN_KEY, newRefreshToken);
    else removeStorage(REFRESH_TOKEN_KEY);
    writeStorage(TOKEN_KEY, newToken);
    void forgetOfflineData(newUser.id);
    // Un autre compte recevait ses rappels ici (essai sans compte, session expirée) : ils cessent.
    // Dans l'app, l'API retire elle-même le jeton du téléphone à l'ancien compte (device-tokens).
    if (previousUser?.id === newUser.id) return;
    // Animal rattaché : l'abonnement a suivi dans le compte, il reste ; sinon il n'est plus à personne ici.
    void (previousToken && previousUser && !options.guestSettled ? unsubscribeFromPush(previousToken) : releaseForeignSubscription(newToken)).catch(() => undefined);
  };

  const updateToken = (newToken: string, newRefreshToken?: string) => {
    setToken(newToken);
    writeStorage(TOKEN_KEY, newToken);
    if (newRefreshToken) writeStorage(REFRESH_TOKEN_KEY, newRefreshToken);
  };

  const logout = () => {
    // Libère l'abonnement push de CE navigateur (serveur puis navigateur), en best effort et
    // sans attendre : sinon les rappels du compte continuaient d'arriver après la déconnexion.
    const accessToken = readStorage(TOKEN_KEY) ?? token;
    // App native (W6-07) : jeton de push de l'appareil, retiré du compte (logout + DELETE).
    const deviceToken = isNative() ? currentNativePushToken() : null;
    if (accessToken) {
      void unsubscribeFromPush(accessToken).catch(() => false);
    }
    if (deviceToken) void unregisterNativePush(accessToken).catch(() => undefined);
    revokeRefreshToken(readStorage(REFRESH_TOKEN_KEY), deviceToken);
    clearSessionEnd();
    clearSession();
  };

  const logoutAll = async () => {
    const current = readStorage(TOKEN_KEY) ?? token;
    if (current) {
      // Libère d'abord l'abonnement push de ce navigateur, tant que la session est valide
      // (logout-all supprime de toute façon tous les jetons natifs côté serveur).
      await unsubscribeFromPush(current).catch(() => false);
      if (isNative()) await unregisterNativePush(current).catch(() => undefined);
      // Le refresh token est lu AVANT l'appel : un refresh révoqué le retire du stockage.
      const refreshToken = readStorage(REFRESH_TOKEN_KEY);
      try {
        // Via safeFetch : access token expiré → refresh puis rejeu (sinon rien n'était révoqué).
        await api.logoutAll(readStorage(TOKEN_KEY) ?? current);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          // Session déjà perdue côté serveur : on révoque au moins celle de cet appareil et on
          // signale l'échec (les autres appareils n'ont pas pu être déconnectés).
          revokeRefreshToken(refreshToken);
          clearSession('ended');
        }
        throw err;
      }
    }
    clearSession('everywhere');
  };

  return (
    <AuthContext.Provider
      value={{ user, token, login, updateToken, logout, logoutAll, isLoading, setUser, saveUser, reloadUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
