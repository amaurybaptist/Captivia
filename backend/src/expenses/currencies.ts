/**
 * Devises acceptées (ISO 4217, codes actifs) et leur nombre de décimales. Les montants sont stockés
 * dans la plus petite unité : 1234 vaut 12,34 € mais 1 234 ¥ et 1,234 KWD.
 *
 * Même liste dans `frontend/src/lib/currencies.ts` (un test du frontend compare les deux).
 */
const TWO_DECIMALS =
  'AED ANG AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CNY CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF ILS INR JMD KES KGS KYD KZT LKR LRD LSL MAD MDL MKD MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE SRD SSP STN SVC SZL THB TJS TMT TOP TRY TTD TWD UAH USD UYU VES WST XCD ZAR ZMW';
/** Sans décimale : aussi les devises dont les centimes ne circulent plus, où une facture dépasse vite un million. */
const NO_DECIMALS =
  'AFN ALL AMD BIF CLP COP DJF GNF IDR IQD IRR ISK JPY KHR KMF KPW KRW LAK LBP MGA MMK MNT PKR PYG RWF SOS SYP TZS UGX UZS VND VUV XAF XOF XPF YER';
const THREE_DECIMALS = 'BHD JOD KWD LYD OMR TND';

export const CURRENCY_DECIMALS: Readonly<Record<string, number>> =
  Object.fromEntries([
    ...TWO_DECIMALS.split(' ').map((code) => [code, 2] as const),
    ...NO_DECIMALS.split(' ').map((code) => [code, 0] as const),
    ...THREE_DECIMALS.split(' ').map((code) => [code, 3] as const),
  ]);

export const CURRENCY_CODES = Object.keys(CURRENCY_DECIMALS);
