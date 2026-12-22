/**
 * Devises des dépenses. Les montants circulent en nombres entiers, dans la plus petite unité de la
 * devise : 1234 vaut 12,34 € mais 1 234 ¥ et 1,234 KWD.
 *
 * Même liste que `backend/src/expenses/currencies.ts` (un test compare les deux).
 */
const TWO_DECIMALS =
  'AED ANG AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CNY CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF ILS INR JMD KES KGS KYD KZT LKR LRD LSL MAD MDL MKD MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE SRD SSP STN SVC SZL THB TJS TMT TOP TRY TTD TWD UAH USD UYU VES WST XCD ZAR ZMW';
/** Sans décimale : aussi les devises dont les centimes ne circulent plus, où une facture dépasse vite un million. */
const NO_DECIMALS = 'AFN ALL AMD BIF CLP COP DJF GNF IDR IQD IRR ISK JPY KHR KMF KPW KRW LAK LBP MGA MMK MNT PKR PYG RWF SOS SYP TZS UGX UZS VND VUV XAF XOF XPF YER';
const THREE_DECIMALS = 'BHD JOD KWD LYD OMR TND';

export const CURRENCY_DECIMALS: Readonly<Record<string, number>> = Object.fromEntries([
  ...TWO_DECIMALS.split(' ').map((code) => [code, 2] as const),
  ...NO_DECIMALS.split(' ').map((code) => [code, 0] as const),
  ...THREE_DECIMALS.split(' ').map((code) => [code, 3] as const),
]);
export const CURRENCY_CODES = Object.keys(CURRENCY_DECIMALS).sort();

/** Les textes « pt » sont ceux du Portugal ; pour `Intl`, « pt » seul est le Brésil. */
const numberLocale = (locale: string) => (locale === 'pt' ? 'pt-PT' : locale);

const decimalsOf = (currency: string) => CURRENCY_DECIMALS[currency] ?? 2;

/** Pays (ISO 3166) → devise en cours, pour proposer la bonne dès la première dépense. */
const EURO_COUNTRIES = 'AD AT AX BE BG BL CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM TF VA XK YT';
const OTHER_COUNTRIES =
  'AE:AED AL:ALL AM:AMD AO:AOA AR:ARS AU:AUD AZ:AZN BA:BAM BD:BDT BF:XOF BH:BHD BI:BIF BJ:XOF BO:BOB BR:BRL BW:BWP BY:BYN CA:CAD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CL:CLP CM:XAF CN:CNY CO:COP CR:CRC CU:CUP CV:CVE CZ:CZK DJ:DJF DK:DKK DO:DOP DZ:DZD EC:USD EG:EGP ET:ETB GA:XAF GB:GBP GE:GEL GH:GHS GN:GNF GQ:XAF GT:GTQ GW:XOF HK:HKD HN:HNL HT:HTG HU:HUF ID:IDR IL:ILS IN:INR IQ:IQD IS:ISK JM:JMD JO:JOD JP:JPY KE:KES KH:KHR KM:KMF KR:KRW KW:KWD KZ:KZT LA:LAK LB:LBP LI:CHF LK:LKR MA:MAD MD:MDL MG:MGA MK:MKD ML:XOF MO:MOP MR:MRU MU:MUR MX:MXN MY:MYR MZ:MZN NC:XPF NE:XOF NG:NGN NI:NIO NO:NOK NP:NPR NZ:NZD OM:OMR PA:PAB PE:PEN PF:XPF PH:PHP PK:PKR PL:PLN PR:USD PY:PYG QA:QAR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SC:SCR SE:SEK SG:SGD SN:XOF ST:STN SV:USD TD:XAF TG:XOF TH:THB TL:USD TN:TND TR:TRY TW:TWD TZ:TZS UA:UAH UG:UGX US:USD UY:UYU VE:VES VN:VND WF:XPF ZA:ZAR ZM:ZMW';
const CURRENCY_OF: Readonly<Record<string, string>> = Object.fromEntries([
  ...EURO_COUNTRIES.split(' ').map((country) => [country, 'EUR']),
  ...OTHER_COUNTRIES.split(' ').map((pair) => pair.split(':')),
]);

/** Fuseaux de pays dont la langue seule ne dit pas la monnaie (« fr » en Suisse, « en » en Irlande…). */
const COUNTRY_OF_TIME_ZONE: Readonly<Record<string, string>> = {
  'Europe/Zurich': 'CH',
  'Europe/Vaduz': 'LI',
  'Europe/London': 'GB',
  'Europe/Dublin': 'IE',
  'America/Toronto': 'CA',
  'America/Montreal': 'CA',
  'America/Halifax': 'CA',
  'America/Winnipeg': 'CA',
  'America/Edmonton': 'CA',
  'America/Vancouver': 'CA',
  'America/Sao_Paulo': 'BR',
  'America/Mexico_City': 'MX',
  'America/Argentina/Buenos_Aires': 'AR',
  'America/Bogota': 'CO',
  'America/Santiago': 'CL',
  'America/Lima': 'PE',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Pacific/Auckland': 'NZ',
  'Africa/Casablanca': 'MA',
  'Africa/Algiers': 'DZ',
  'Africa/Tunis': 'TN',
  'Africa/Dakar': 'SN',
  'Africa/Abidjan': 'CI',
};
/** Pays d'origine des langues de l'app, quand l'appareil ne dit rien de plus. */
const COUNTRY_OF_LOCALE: Readonly<Record<string, string>> = { fr: 'FR', en: 'US', de: 'DE', es: 'ES', it: 'IT', pt: 'PT' };

const countryOfTag = (tag: string): string | undefined => /[-_]([A-Z]{2})\b/.exec(tag)?.[1];

/** Devise la plus probable d'après la langue et la région de l'appareil. */
export function guessCurrency(locale: string, languages: readonly string[] = [], timeZone = ''): string {
  const countries = [languages.map(countryOfTag).find(Boolean), COUNTRY_OF_TIME_ZONE[timeZone], COUNTRY_OF_LOCALE[locale]];
  return countries.map((country) => (country ? CURRENCY_OF[country] : undefined)).find(Boolean) ?? 'EUR';
}

export function deviceCurrency(locale: string): string {
  try {
    return guessCurrency(locale, navigator.languages ?? [navigator.language], Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return guessCurrency(locale);
  }
}

const STORAGE_KEY = 'captivia.currency';

export function storedCurrency(): string | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value && value in CURRENCY_DECIMALS ? value : null;
  } catch {
    return null;
  }
}

export function storeCurrency(currency: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, currency);
  } catch {
    // stockage refusé : la devise de la dernière dépense prendra le relais
  }
}

export function currencyName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Montant dans son unité usuelle (12,34 pour 1234 centimes). */
export const toUnits = (cents: number, currency: string) => cents / 10 ** decimalsOf(currency);

export function formatMoney(cents: number, currency: string, locale: string): string {
  const digits = decimalsOf(currency);
  return new Intl.NumberFormat(numberLocale(locale), {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(toUnits(cents, currency));
}

/** Montant tel qu'on le retape : sans symbole ni séparateur de milliers. */
export function amountToInput(cents: number, currency: string, locale: string): string {
  const digits = decimalsOf(currency);
  return new Intl.NumberFormat(numberLocale(locale), { useGrouping: false, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(toUnits(cents, currency));
}

/** Plafond de l'API, dans la plus petite unité. */
export const MAX_AMOUNT = 100_000_000;
export type AmountError = 'empty' | 'unreadable' | 'decimals' | 'outOfBounds';

const groupSeparator = (locale: string) =>
  new Intl.NumberFormat(numberLocale(locale), { useGrouping: true }).formatToParts(1_234_567).find((part) => part.type === 'group')?.value;

/** Symbole ou code de la devise choisie, collé avec le montant (« 12,50 € ») ; ceux d'une autre devise restent illisibles. */
function withoutSymbol(text: string, currency: string, locale: string): string {
  const written = (['symbol', 'narrowSymbol'] as const).map(
    (currencyDisplay) => new Intl.NumberFormat(numberLocale(locale), { style: 'currency', currency, currencyDisplay }).formatToParts(1).find((part) => part.type === 'currency')?.value.replace(/\s/g, ''),
  );
  for (const mark of [...written, currency]) {
    if (!mark) continue;
    if (text.startsWith(mark)) return text.slice(mark.length);
    if (text.endsWith(mark)) return text.slice(0, -mark.length);
  }
  return text;
}

/**
 * Lit un montant tapé ou collé : « 12,50 », « 12.50 », « 1 234,50 », « 1.234,50 », « 1,234.50 ». Un
 * séparateur isolé suivi de trois chiffres n'est un séparateur de milliers que dans la langue où il
 * l'est ; sinon la saisie est refusée plutôt que devinée.
 */
export function parseAmount(raw: string, currency: string, locale: string): { cents: number } | { error: AmountError } {
  const text = withoutSymbol(raw.replace(/[\s'’]/g, ''), currency, locale);
  if (!text) return { error: 'empty' };
  if (!/^[\d.,]*\d[\d.,]*$/.test(text)) return { error: 'unreadable' };

  const digits = decimalsOf(currency);
  const separators = [...text].filter((c) => c === '.' || c === ',');
  const last = separators.at(-1);
  let decimalAt = last ? text.lastIndexOf(last) : -1;
  if (last && new Set(separators).size === 1) {
    // « 0.500 » : un groupe de milliers ne commence jamais par zéro, c'est une décimale.
    const grouped = separators.length > 1 || (!text.startsWith('0') && text.length - decimalAt - 1 === 3 && last === groupSeparator(locale));
    if (grouped) decimalAt = -1;
  }
  const whole = decimalAt < 0 ? text : text.slice(0, decimalAt);
  const fraction = decimalAt < 0 ? '' : text.slice(decimalAt + 1);
  if (/[.,]/.test(whole) && !/^[1-9]\d{0,2}([.,])\d{3}(?:\1\d{3})*$/.test(whole)) return { error: 'unreadable' };
  if (fraction.length > digits) return { error: 'decimals' };

  const cents = Number(whole.replace(/[.,]/g, '') || 0) * 10 ** digits + Number(fraction.padEnd(digits, '0') || 0);
  return cents < 1 || cents > MAX_AMOUNT ? { error: 'outOfBounds' } : { cents };
}
