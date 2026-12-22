'use client';

import { useSyncExternalStore } from 'react';
import { usePathname } from '@/i18n/navigation';
import { APP_HOME_PATH, internalPath } from './deep-links';

/**
 * Page à retrouver après la connexion (`/login?next=/communaute/publication/<id>`).
 *
 * `next` vient de l'URL : seuls les chemins connus de l'app sont suivis (`internalPath`), jamais une
 * adresse externe. La query est lue dans `window.location` et non par `useSearchParams`, qui
 * retirerait le formulaire de connexion du HTML exporté.
 */
const noSubscription = () => () => undefined;

function useLocationSearch(): string {
  return useSyncExternalStore(
    noSubscription,
    () => window.location.search,
    () => '',
  );
}

export function withNext(href: string, next: string | null | undefined): string {
  // L'accueil est déjà la destination par défaut.
  return next && next !== APP_HOME_PATH ? `${href}?next=${encodeURIComponent(next)}` : href;
}

/** `next` de l'URL courante, validé ; null sinon. */
export function useNextPath(): string | null {
  return internalPath(new URLSearchParams(useLocationSearch()).get('next'));
}

/** Page de session (`/login`, `/register`, `/sauvegarder`) avec retour à la page affichée. */
export function useAuthHref(href: string): string {
  const pathname = usePathname();
  const search = useLocationSearch();
  return withNext(href, internalPath(`${pathname}${search}`));
}

/** Même adresse, pour une redirection déclenchée hors du rendu (`router.push(loginHref())`). */
export function loginHref(): string {
  return withNext('/login', internalPath(`${window.location.pathname}${window.location.search}`));
}
