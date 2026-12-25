/**
 * Couche plateforme web / natif (W6-02 à W6-05, D-11).
 *
 * - `isNative()` : vrai seulement dans l'app Capacitor (iOS / Android).
 * - `openExternal(url)` : ouvre un lien dans le navigateur système (boutiques, sources : jamais dans la WebView).
 * - `tokenStorage` : stockage de session, Preferences sur natif + miroir localStorage, localStorage seul sur le web.
 * - `animalDetailPath` / `speciesPath` / `publicAnimalPath` / `communityPostPath`… : chemins des fiches selon la cible
 *   (routes dynamiques sur le web, routes à query `?id=` dans l'export statique mobile).
 */
import { useMemo, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { Capacitor } from '@capacitor/core';

/** Vrai dans le bundle de l'app (export statique `npm run build:mobile`), faux sur le web. */
export const IS_MOBILE_BUILD = process.env.NEXT_PUBLIC_MOBILE_BUILD === '1';

export function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

const noopSubscribe = () => () => {};

/** `isNative()` lu après l'hydratation (le HTML exporté est celui du web : faux au premier rendu). */
export function useIsNative(): boolean {
  return useSyncExternalStore(noopSubscribe, isNative, () => false);
}

export function getPlatform(): 'ios' | 'android' | 'web' {
  const p = isNative() ? Capacitor.getPlatform() : 'web';
  return p === 'ios' || p === 'android' ? p : 'web';
}

/**
 * Ouvre `url` (http/https uniquement) hors de l'application.
 * Sur natif, Capacitor délègue toute navigation vers un hôte externe au système
 * (Safari / navigateur par défaut, ou l'app du site si installée) : la WebView n'affiche jamais la page.
 * Sur le web, nouvel onglet sans `window.opener`.
 * @returns false si l'URL est refusée (schéma non http(s), URL invalide).
 */
export function openExternal(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (typeof window === 'undefined') return false;
  window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
  return true;
}

/**
 * Module du plugin, chargé à la demande (le bundle web ne l'embarque pas). Toujours le MODULE, à
 * déstructurer au point d'usage, jamais le plugin : c'est un Proxy qui répond à toute propriété, y
 * compris `then`. Une promesse résolue avec lui le prend pour un « thenable » et n'aboutit jamais.
 */
const importPreferences = () => import('@capacitor/preferences');

/** Écritures par clé depuis le lancement : une lecture native commencée avant ne doit pas les défaire. */
const writes = new Map<string, number>();
const countWrite = (key: string) => writes.set(key, (writes.get(key) ?? 0) + 1);
const writesOf = (keys: readonly string[]) => keys.reduce((sum, key) => sum + (writes.get(key) ?? 0), 0);

function persistNative(key: string, value: string | null): void {
  if (!isNative()) return;
  importPreferences()
    .then(({ Preferences }) => (value === null ? Preferences.remove({ key }) : Preferences.set({ key, value })))
    .catch(() => {
      // Échec natif : le miroir localStorage garde la session pour la durée de vie de la WebView.
    });
}

/** Au-delà, l'app démarre avec localStorage : un pont natif muet ne doit pas retenir l'écran. */
export const HYDRATE_TIMEOUT_MS = 2_000;

/** Attente maximale d'une lecture native en retard avant de créer une nouvelle session d'invité. */
export const NATIVE_SETTLE_TIMEOUT_MS = 8_000;

/** Lecture native en cours, ou terminée. */
let nativeRead: Promise<void> = Promise.resolve();

/** Valeurs natives des clés, lues ensemble : jamais un jeton récent avec un ancien. */
async function readNative(keys: readonly string[]): Promise<Array<[string, string | null]>> {
  const { Preferences } = await importPreferences();
  return Promise.all(
    keys.map(async (key): Promise<[string, string | null]> => [key, (await Preferences.get({ key })).value]),
  );
}

function holdsAny(keys: readonly string[]): boolean {
  try {
    return keys.some((key) => localStorage.getItem(key) !== null);
  } catch {
    return false;
  }
}

/** @returns vrai si une valeur native a été recopiée. */
function applyNative(values: ReadonlyArray<[string, string | null]>): boolean {
  let restored = false;
  for (const [key, value] of values) {
    try {
      const local = localStorage.getItem(key);
      if (value === null) {
        // Session antérieure à Preferences (ou écrite avant l'hydratation) : on la persiste.
        if (local !== null) persistNative(key, local);
      } else if (value !== local) {
        localStorage.setItem(key, value);
        restored = true;
      }
    } catch {
      // localStorage indisponible : rien à restaurer
    }
  }
  return restored;
}

/**
 * Stockage des jetons de session, à sémantique localStorage (synchrone, peut lever si le stockage est bloqué).
 *
 * Sur le web : strictement localStorage (comportement inchangé).
 * Sur natif : écriture double, Preferences (UserDefaults / SharedPreferences, persistant, hors de la
 * WebView que iOS peut purger) + localStorage (lecteurs synchrones existants : api.ts, pages). Au
 * démarrage, `hydrate()` recopie Preferences → localStorage avant la lecture de la session.
 */
export const tokenStorage = {
  getItem(key: string): string | null {
    return localStorage.getItem(key);
  },
  setItem(key: string, value: string): void {
    countWrite(key);
    localStorage.setItem(key, value);
    persistNative(key, value);
  },
  removeItem(key: string): void {
    countWrite(key);
    localStorage.removeItem(key);
    persistNative(key, null);
  },
  /**
   * Natif : restaure dans localStorage les clés persistées par Preferences. Sans effet sur le web.
   * Aboutit toujours, en `HYDRATE_TIMEOUT_MS` au plus (repli sur localStorage). Si la réponse native
   * arrive après ce délai, elle n'est appliquée que si localStorage est vide et que rien n'a été écrit
   * entre-temps (une session déjà affichée peut être en cours de renouvellement) ; `onLate` prévient
   * alors l'appelant : une session d'invité ne se retrouve pas autrement.
   */
  async hydrate(keys: readonly string[], onLate?: () => void): Promise<void> {
    if (!isNative()) return;
    const before = writesOf(keys);
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = readNative(keys)
      .then((values) => {
        if (writesOf(keys) !== before || (timedOut && holdsAny(keys))) return;
        if (applyNative(values) && timedOut) onLate?.();
      })
      .catch(() => {
        // Plugin indisponible : on reste sur localStorage.
      });
    nativeRead = read;
    const guard = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        resolve();
      }, HYDRATE_TIMEOUT_MS);
    });
    await Promise.race([read, guard]);
    clearTimeout(timer);
  },
  /**
   * Aboutit quand la lecture native lancée par `hydrate()` est terminée, en `NATIVE_SETTLE_TIMEOUT_MS`
   * au plus. À attendre avant de créer un compte d'invité, qui remplacerait celui de l'appareil.
   */
  async settled(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      nativeRead,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, NATIVE_SETTLE_TIMEOUT_MS);
      }),
    ]);
    clearTimeout(timer);
  },
};

const enc = encodeURIComponent;

/** Fiche d'un animal : `/mes-animaux/<id>` (web) ou `/mes-animaux/detail?id=<id>` (app). */
export function animalDetailPath(id: string | number): string {
  return IS_MOBILE_BUILD ? `/mes-animaux/detail?id=${enc(String(id))}` : `/mes-animaux/${enc(String(id))}`;
}

/** Carnet imprimable : `/mes-animaux/<id>/carnet` (web) ou `/mes-animaux/carnet?id=<id>` (app). */
export function animalCarnetPath(id: string | number): string {
  return IS_MOBILE_BUILD ? `/mes-animaux/carnet?id=${enc(String(id))}` : `/mes-animaux/${enc(String(id))}/carnet`;
}

/** Relevés d'habitat : `/mes-animaux/<id>/releves` (web) ou `/mes-animaux/releves?id=<id>` (app). */
export function animalReadingsPath(id: string | number): string {
  return IS_MOBILE_BUILD ? `/mes-animaux/releves?id=${enc(String(id))}` : `/mes-animaux/${enc(String(id))}/releves`;
}

/**
 * Affiche ou étiquette imprimable : `/mes-animaux/<id>/affiche` (web) ou `/mes-animaux/affiche?id=<id>`
 * (app) ; `modele=etiquette` ouvre l'étiquette de médaille.
 */
export function animalPosterPath(id: string | number, model: 'affiche' | 'etiquette' = 'affiche'): string {
  const label = model === 'etiquette';
  if (IS_MOBILE_BUILD) return `/mes-animaux/affiche?id=${enc(String(id))}${label ? '&modele=etiquette' : ''}`;
  return `/mes-animaux/${enc(String(id))}/affiche${label ? '?modele=etiquette' : ''}`;
}

/** Fiche espèce : `/species/<id>` (web) ou `/species?id=<id>` (app). */
export function speciesPath(id: string | number): string {
  return IS_MOBILE_BUILD ? `/species?id=${enc(String(id))}` : `/species/${enc(String(id))}`;
}

/** Page publique (QR) : `/animal-public/<slug>` (web) ou `/animal-public?slug=<slug>` (app). */
export function publicAnimalPath(slug: string): string {
  return IS_MOBILE_BUILD ? `/animal-public?slug=${enc(slug)}` : `/animal-public/${enc(slug)}`;
}

/**
 * Publication de la communauté : `/communaute/publication/<id>` (web) ou `/communaute/publication?id=<id>`
 * (app) ; avec `commentId`, la page s'ouvre sur cette réponse.
 */
export function communityPostPath(id: string, commentId?: string | null): string {
  const page = IS_MOBILE_BUILD ? `/communaute/publication?id=${enc(id)}` : `/communaute/publication/${enc(id)}`;
  return commentId ? `${page}#reponse-${enc(commentId)}` : page;
}

/** Profil public d'un membre : `/communaute/u/<pseudo>` (web) ou `/communaute/u?handle=<pseudo>` (app). */
export function communityProfilePath(handle: string): string {
  return IS_MOBILE_BUILD ? `/communaute/u?handle=${enc(handle)}` : `/communaute/u/${enc(handle)}`;
}

/** Thème d'une espèce : `/communaute/theme/<id>` (web) ou `/communaute/theme?id=<id>` (app). */
export function communityTopicPath(speciesId: string | number): string {
  const id = enc(String(speciesId));
  return IS_MOBILE_BUILD ? `/communaute/theme?id=${id}` : `/communaute/theme/${id}`;
}

/**
 * Conversation privée avec un membre : `/communaute/messages/<pseudo>` (web) ou
 * `/communaute/messages?handle=<pseudo>` (app ; la page liste les conversations sans `handle`).
 */
export function communityConversationPath(handle: string): string {
  return IS_MOBILE_BUILD ? `/communaute/messages?handle=${enc(handle)}` : `/communaute/messages/${enc(handle)}`;
}

/**
 * Décision de modération me concernant (lien envoyé par e-mail) : `/communaute/decisions/<id>` (web)
 * ou `/communaute/decisions?id=<id>` (app ; la page liste aussi les décisions sans `id`).
 */
export function communityDecisionPath(id: string): string {
  return IS_MOBILE_BUILD ? `/communaute/decisions?id=${enc(id)}` : `/communaute/decisions/${enc(id)}`;
}

/**
 * Routes à query de l'app mobile (W6-02) : fournit aux pages web dynamiques (`params: Promise<…>`)
 * des paramètres lus dans `?<name>=`. Promesse stable tant que la valeur ne change pas.
 * À utiliser sous une frontière <Suspense> (exigée par useSearchParams dans un export statique).
 */
export function useQueryRouteParams<K extends string>(name: K): Promise<{ locale: string } & Record<K, string>> {
  const locale = useLocale();
  const value = useSearchParams().get(name) ?? '';
  return useMemo(
    () => Promise.resolve({ locale, [name]: value } as { locale: string } & Record<K, string>),
    [locale, name, value],
  );
}
