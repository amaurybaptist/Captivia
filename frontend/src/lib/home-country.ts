'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { LEGAL_AUTHORITIES } from '@/content/legal-sources';

/**
 * Pays dont les règles s'affichent en premier. L'app ne demande pas où l'on vit : il se déduit du
 * fuseau horaire, puis de la région du navigateur, puis de la langue de l'app ; on peut le corriger,
 * et ce choix reste sur l'appareil.
 */
const KEY = 'captivia.legal-country';
const EVENT = 'captivia:legal-country';

const BY_TIME_ZONE: Record<string, string> = {
  'Europe/Paris': 'FR',
  'Europe/Brussels': 'BE',
  'Europe/Zurich': 'CH',
  'Europe/Busingen': 'DE',
  'Europe/Luxembourg': 'LU',
  'Europe/Berlin': 'DE',
  'Europe/Madrid': 'ES',
  'Africa/Ceuta': 'ES',
  'Atlantic/Canary': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Lisbon': 'PT',
  'Atlantic/Madeira': 'PT',
  'Atlantic/Azores': 'PT',
  'Europe/London': 'GB',
  'Europe/Belfast': 'GB',
};
const BY_LOCALE: Record<string, string> = { fr: 'FR', de: 'DE', es: 'ES', it: 'IT', pt: 'PT', en: 'GB' };

export const LEGAL_COUNTRIES = [...new Set(LEGAL_AUTHORITIES.map((a) => a.country.split('-')[0]))];
const isCovered = (code: string | null | undefined): code is string => Boolean(code && LEGAL_COUNTRIES.includes(code));

/** Rendu serveur et premier affichage : la langue seule. */
export const countryForLocale = (locale: string) => BY_LOCALE[locale] ?? 'FR';

export function guessCountry(locale: string): string {
  const zone = BY_TIME_ZONE[Intl.DateTimeFormat().resolvedOptions().timeZone];
  if (zone) return zone;
  const region = (navigator.languages ?? [navigator.language]).map((tag) => tag?.split('-')[1]?.toUpperCase()).find(isCovered);
  return region ?? countryForLocale(locale);
}

let chosen: string | null = null;

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function read(locale: string): string {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch {
    // Stockage refusé : le choix vaut pour la visite en cours.
    stored = chosen;
  }
  return isCovered(stored) ? stored : guessCountry(locale);
}

export function useHomeCountry(locale: string): [country: string, choose: (country: string) => void] {
  const country = useSyncExternalStore(
    subscribe,
    () => read(locale),
    () => countryForLocale(locale),
  );
  const choose = useCallback((next: string) => {
    chosen = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Voir `read`.
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [country, choose];
}
