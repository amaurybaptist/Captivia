/**
 * Devises acceptées (ISO 4217, codes actifs) et leur nombre de décimales. Les montants sont stockés
 * dans la plus petite unité : 1234 vaut 12,34 € mais 1 234 ¥ et 1,234 KWD.
 *
 * Même liste dans `frontend/src/lib/currencies.ts` (un test du frontend compare les deux).
 */
const TWO_DECIMALS =
  'AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CNY COP CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF IDR ILS INR IRR JMD KES KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD TZS UAH USD UYU UZS VES WST XCD YER ZAR ZMW';
const NO_DECIMALS =
  'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF';
const THREE_DECIMALS = 'BHD IQD JOD KWD LYD OMR TND';

export const CURRENCY_DECIMALS: Readonly<Record<string, number>> =
  Object.fromEntries([
    ...TWO_DECIMALS.split(' ').map((code) => [code, 2] as const),
    ...NO_DECIMALS.split(' ').map((code) => [code, 0] as const),
    ...THREE_DECIMALS.split(' ').map((code) => [code, 3] as const),
  ]);

export const CURRENCY_CODES = Object.keys(CURRENCY_DECIMALS);
