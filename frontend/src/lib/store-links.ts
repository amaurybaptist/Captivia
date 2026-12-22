/**
 * Fiches de l'application sur les stores, affichées sur le web (« l'abonnement se prend dans l'app
 * mobile »). Tant que l'app n'est pas publiée, chaque lien vaut `LEGAL_PENDING`
 * (même convention que `src/lib/legal.ts`) : renseigner `NEXT_PUBLIC_APP_STORE_URL` et
 * `NEXT_PUBLIC_PLAY_STORE_URL` (Netlify) à la publication, voir docs/DEPLOY.md.
 */
import { LEGAL_PENDING, isLegalPending } from './legal';

export interface StoreLink {
  key: 'appStore' | 'googlePlay';
  /** Nom de marque du store (non traduit). */
  name: string;
  /** Système des appareils servis par ce store. */
  platform: 'iOS' | 'Android';
  /** URL https de la fiche, ou `LEGAL_PENDING`. */
  href: string;
}

function httpsUrl(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return LEGAL_PENDING;
  try {
    return new URL(value).protocol === 'https:' ? value : LEGAL_PENDING;
  } catch {
    return LEGAL_PENDING;
  }
}

export function storeLinks(): StoreLink[] {
  return [
    {
      key: 'appStore',
      name: 'App Store',
      platform: 'iOS',
      href: httpsUrl(process.env.NEXT_PUBLIC_APP_STORE_URL),
    },
    {
      key: 'googlePlay',
      name: 'Google Play',
      platform: 'Android',
      href: httpsUrl(process.env.NEXT_PUBLIC_PLAY_STORE_URL),
    },
  ];
}

/** Vrai tant que le lien n'est pas renseigné. */
export function isPendingStoreLink(link: StoreLink): boolean {
  return isLegalPending(link.href);
}

/** Stores où l'app est publiée. Seuls ceux-là sont nommés sur le site : liste vide, aucune app annoncée. */
export function publishedStoreLinks(): StoreLink[] {
  return storeLinks().filter((link) => !isPendingStoreLink(link));
}
