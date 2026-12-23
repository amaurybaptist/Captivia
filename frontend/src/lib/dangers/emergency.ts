/** Numéro d'urgence : pays probable, choix mémorisé, ouverture au moment de la lecture. */
import { EMERGENCY, type EmergencyCountry, type EmergencyService, type OpeningSlot } from './data';

/** Pays sans donnée : la page donne la consigne générale (appeler un vétérinaire), jamais un numéro. */
export const OTHER_COUNTRY = 'OTHER';
export const EMERGENCY_COUNTRIES: readonly string[] = EMERGENCY.map((entry) => entry.country);
const STORAGE_KEY = 'captivia.emergency-country';
/** Pays où se trouvait l'appareil au moment du choix. */
const PLACE_KEY = 'captivia.emergency-country-place';
const CHANGED = 'captivia:emergency-country';

const ZONES: Record<string, string[]> = {
  FR: ['Europe/Paris', 'America/Guadeloupe', 'America/Martinique', 'America/Cayenne', 'America/Miquelon', 'America/St_Barthelemy', 'America/Marigot', 'Indian/Reunion', 'Indian/Mayotte', 'Pacific/Noumea', 'Pacific/Tahiti', 'Pacific/Marquesas', 'Pacific/Gambier'],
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
    // Anciens noms, que certains navigateurs donnent encore.
    'America/Indianapolis', 'America/Louisville', 'America/Fort_Wayne',
  ],
  CA: [
    'America/Toronto', 'America/Montreal', 'America/Vancouver', 'America/Edmonton', 'America/Winnipeg', 'America/Halifax', 'America/Regina', 'America/Swift_Current',
    'America/St_Johns', 'America/Moncton', 'America/Glace_Bay', 'America/Goose_Bay', 'America/Blanc-Sablon', 'America/Whitehorse', 'America/Dawson', 'America/Dawson_Creek',
    'America/Fort_Nelson', 'America/Creston', 'America/Yellowknife', 'America/Inuvik', 'America/Cambridge_Bay', 'America/Rankin_Inlet', 'America/Resolute', 'America/Iqaluit',
    'America/Nipigon', 'America/Thunder_Bay', 'America/Atikokan', 'America/Coral_Harbour', 'America/Rainy_River', 'America/Pangnirtung',
  ],
};
const US_PREFIXES = /^America\/(Indiana|Kentucky|North_Dakota)\//;
/** Langue de la page sans autre indice. L'anglais ne désigne aucun pays : consigne générale. */
const BY_LOCALE: Record<string, string> = { fr: 'FR', de: 'DE', es: 'ES', it: 'IT', pt: 'PT' };

const known = (code: string | undefined): code is string => code !== undefined && EMERGENCY_COUNTRIES.includes(code);

/** Pays où se trouve l'appareil d'après son fuseau ; `null` quand le fuseau ne le dit pas. */
export function countryOfZone(timeZone: string | undefined): string | null {
  if (!timeZone?.includes('/') || timeZone.startsWith('Etc/')) return null;
  if (US_PREFIXES.test(timeZone)) return 'US';
  return Object.keys(ZONES).find((code) => ZONES[code].includes(timeZone)) ?? OTHER_COUNTRY;
}

/**
 * Le fuseau horaire dit où se trouve la personne, la langue du navigateur seulement d'où elle vient :
 * un numéro d'urgence se choisit d'abord sur le lieu.
 */
export function guessCountry(locale: string, languages: readonly string[], timeZone: string | undefined): string {
  const here = countryOfZone(timeZone);
  if (here) return here;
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

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Le choix gardé vaut là où il a été fait. En voyage, l'appareil a changé de pays : le numéro de la maison
 * n'est plus le bon, celui du lieu reprend la main, et le choix revient au retour.
 */
export function countryToShow(stored: { code: string; place: string | null } | null, here: string | null, guess: string): string {
  if (!stored) return guess;
  return stored.place && here && stored.place !== here ? here : stored.code;
}

/** Sans stockage, le choix tient le temps de la visite. */
let chosen: { code: string; place: string | null } | null = null;
export function readCountry(locale: string): string {
  let stored = chosen;
  try {
    const code = localStorage.getItem(STORAGE_KEY);
    if (!stored && code && (known(code) || code === OTHER_COUNTRY)) stored = { code, place: localStorage.getItem(PLACE_KEY) };
  } catch {
    // Stockage bloqué : on devine.
  }
  return countryToShow(stored, countryOfZone(zone()), guessCountry(locale, navigator.languages ?? [navigator.language], zone()));
}
export function writeCountry(code: string): void {
  chosen = { code, place: countryOfZone(zone()) };
  try {
    localStorage.setItem(STORAGE_KEY, code);
    if (chosen.place) localStorage.setItem(PLACE_KEY, chosen.place);
    else localStorage.removeItem(PLACE_KEY);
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
export function localTime(now: Date, timeZone: string): { date: string; day: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(part('weekday')) + 1,
    minute: Number(part('hour')) * 60 + Number(part('minute')),
  };
}

/** Dimanche de Pâques (calcul grégorien anonyme), en millisecondes UTC. */
function easter(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** `date` : « 2026-12-25 » ; `holidays` : « 12-25 » ou « easter+1 ». */
export function isHoliday(date: string, holidays: readonly string[]): boolean {
  const year = Number(date.slice(0, 4));
  return holidays.some((rule) =>
    rule.startsWith('easter') ? new Date(easter(year) + Number(rule.slice(7)) * 86_400_000).toISOString().slice(0, 10) === date : date.slice(5) === rule,
  );
}

/** `null` : horaires non publiés pour les animaux. Un jour férié connu suit l'horaire du dimanche. */
export function isOpen(service: EmergencyService, now: Date, timeZone: string | undefined, holidays: readonly string[] = []): boolean | null {
  if (service.open === 'always') return true;
  if (!service.open || !timeZone) return null;
  const { date, day: weekday, minute } = localTime(now, timeZone);
  const day = isHoliday(date, holidays) ? 7 : weekday;
  return service.open.some((slot: OpeningSlot) => slot.days.includes(day) && minute >= minutes(slot.from) && minute < minutes(slot.to));
}
