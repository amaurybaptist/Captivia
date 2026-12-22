/** Numéro d'urgence : pays probable, choix mémorisé, ouverture au moment de la lecture. */
import { EMERGENCY, type EmergencyCountry, type EmergencyService, type OpeningSlot } from './data';

/** Pays sans donnée : la page donne la consigne générale (appeler un vétérinaire), jamais un numéro. */
export const OTHER_COUNTRY = 'OTHER';
export const EMERGENCY_COUNTRIES: readonly string[] = EMERGENCY.map((entry) => entry.country);
const STORAGE_KEY = 'captivia.emergency-country';
const CHANGED = 'captivia:emergency-country';

const ZONES: Record<string, string[]> = {
  FR: ['Europe/Paris', 'America/Guadeloupe', 'America/Martinique', 'America/Cayenne', 'America/Miquelon', 'America/St_Barthelemy', 'America/Marigot', 'Indian/Reunion', 'Indian/Mayotte', 'Pacific/Noumea', 'Pacific/Tahiti'],
  BE: ['Europe/Brussels'],
  LU: ['Europe/Luxembourg'],
  CH: ['Europe/Zurich', 'Europe/Busingen'],
  DE: ['Europe/Berlin'],
  AT: ['Europe/Vienna'],
  ES: ['Europe/Madrid', 'Atlantic/Canary', 'Africa/Ceuta'],
  IT: ['Europe/Rome'],
  PT: ['Europe/Lisbon', 'Atlantic/Madeira', 'Atlantic/Azores'],
  GB: ['Europe/London', 'Europe/Belfast'],
  IE: ['Europe/Dublin'],
  NL: ['Europe/Amsterdam'],
  US: [
    'America/New_York', 'America/Detroit', 'America/Chicago', 'America/Menominee', 'America/Denver', 'America/Boise', 'America/Phoenix', 'America/Los_Angeles',
    'America/Anchorage', 'America/Juneau', 'America/Sitka', 'America/Metlakatla', 'America/Yakutat', 'America/Nome', 'America/Adak', 'Pacific/Honolulu', 'America/Puerto_Rico',
  ],
  CA: [
    'America/Toronto', 'America/Montreal', 'America/Vancouver', 'America/Edmonton', 'America/Winnipeg', 'America/Halifax', 'America/Regina', 'America/Swift_Current',
    'America/St_Johns', 'America/Moncton', 'America/Glace_Bay', 'America/Goose_Bay', 'America/Blanc-Sablon', 'America/Whitehorse', 'America/Dawson', 'America/Dawson_Creek',
    'America/Fort_Nelson', 'America/Creston', 'America/Yellowknife', 'America/Inuvik', 'America/Cambridge_Bay', 'America/Rankin_Inlet', 'America/Resolute', 'America/Iqaluit',
    'America/Nipigon', 'America/Thunder_Bay', 'America/Atikokan', 'America/Rainy_River', 'America/Pangnirtung',
  ],
};
const US_PREFIXES = /^America\/(Indiana|Kentucky|North_Dakota)\//;
/** Langue de la page sans autre indice. L'anglais ne désigne aucun pays : consigne générale. */
const BY_LOCALE: Record<string, string> = { fr: 'FR', de: 'DE', es: 'ES', it: 'IT', pt: 'PT' };

const known = (code: string | undefined): code is string => code !== undefined && EMERGENCY_COUNTRIES.includes(code);

/**
 * Le fuseau horaire dit où se trouve la personne, la langue du navigateur seulement d'où elle vient :
 * un numéro d'urgence se choisit d'abord sur le lieu.
 */
export function guessCountry(locale: string, languages: readonly string[], timeZone: string | undefined): string {
  if (timeZone && timeZone.includes('/') && !timeZone.startsWith('Etc/')) {
    if (US_PREFIXES.test(timeZone)) return 'US';
    return Object.keys(ZONES).find((code) => ZONES[code].includes(timeZone)) ?? OTHER_COUNTRY;
  }
  for (const tag of languages) {
    const region = tag.match(/^[a-z]{2,3}(?:-[A-Z][a-z]{3})?-([A-Z]{2})\b/)?.[1];
    if (known(region)) return region;
  }
  return BY_LOCALE[locale] ?? OTHER_COUNTRY;
}

export function defaultCountry(locale: string): string {
  return BY_LOCALE[locale] ?? OTHER_COUNTRY;
}

export function emergencyCountry(code: string): EmergencyCountry | null {
  return EMERGENCY.find((entry) => entry.country === code) ?? null;
}

/** Choix fait sur cet appareil, sinon pays probable. Sans stockage, le choix tient le temps de la visite. */
let chosen: string | null = null;
export function readCountry(locale: string): string {
  if (chosen) return chosen;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && (known(stored) || stored === OTHER_COUNTRY)) return stored;
  } catch {
    // Stockage bloqué : on devine.
  }
  return guessCountry(locale, navigator.languages ?? [navigator.language], Intl.DateTimeFormat().resolvedOptions().timeZone);
}
export function writeCountry(code: string): void {
  chosen = code;
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // Le choix reste valable pour cette visite.
  }
  window.dispatchEvent(new Event(CHANGED));
}
export function subscribeCountry(callback: () => void): () => void {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Jour (1 = lundi) et minute de la journée dans le fuseau du service, où que soit la personne. */
export function localTime(now: Date, timeZone: string): { day: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(part('weekday')) + 1, minute: Number(part('hour')) * 60 + Number(part('minute')) };
}

/** `null` : horaires non publiés pour les animaux. Les jours fériés ne sont pas connus : l'horaire reste affiché. */
export function isOpen(service: EmergencyService, now: Date, timeZone: string | undefined): boolean | null {
  if (service.open === 'always') return true;
  if (!service.open || !timeZone) return null;
  const { day, minute } = localTime(now, timeZone);
  return service.open.some((slot: OpeningSlot) => slot.days.includes(day) && minute >= minutes(slot.from) && minute < minutes(slot.to));
}
