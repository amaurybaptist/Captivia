import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CURRENCY_CODES, CURRENCY_DECIMALS, amountToInput, currencyName, formatMoney, guessCurrency, parseAmount, storeCurrency, storedCurrency } from '../currencies';

const LOCALES = ['fr', 'en', 'de', 'es', 'it', 'pt'];

describe('devises', () => {
  it('la liste et les décimales sont celles de l’API', () => {
    const source = readFileSync(join(__dirname, '../../../../backend/src/expenses/currencies.ts'), 'utf8');
    const list = (name: string) => new RegExp(`${name} =\\s*'([A-Z ]+)'`).exec(source)![1].split(' ');
    const api = Object.fromEntries([
      ...list('TWO_DECIMALS').map((code) => [code, 2]),
      ...list('NO_DECIMALS').map((code) => [code, 0]),
      ...list('THREE_DECIMALS').map((code) => [code, 3]),
    ]);
    expect(CURRENCY_DECIMALS).toEqual(api);
  });

  it('chaque devise a un nom et chaque devise proposée est acceptée', () => {
    expect(CURRENCY_CODES.filter((code) => currencyName(code, 'fr') === code)).toEqual([]);
    for (const tag of ['fr-FR', 'fr-CH', 'fr-CA', 'fr-SN', 'fr-NC', 'de-AT', 'pt-BR', 'en-KW', 'bg-BG', 'hr-HR']) {
      expect(CURRENCY_CODES).toContain(guessCurrency('fr', [tag]));
    }
  });

  it.each([
    ['fr', ['fr-CH', 'fr'], 'Europe/Paris', 'CHF'],
    ['fr', ['fr'], 'Europe/Zurich', 'CHF'],
    ['fr', ['fr', 'en-CA'], '', 'CAD'],
    ['en', ['en-GB'], '', 'GBP'],
    ['en', ['en'], 'Europe/Dublin', 'EUR'],
    ['en', ['en'], '', 'USD'],
    ['pt', ['pt-BR'], '', 'BRL'],
    ['pt', ['pt'], '', 'EUR'],
    ['de', ['zh-Hans-CN'], '', 'CNY'],
    ['es', ['es-419'], 'America/Mexico_City', 'MXN'],
    ['fr', ['fr-ZZ'], 'Mars/Olympus', 'EUR'],
  ])('devise proposée : %s, %p, %s → %s', (locale, languages, zone, expected) => {
    expect(guessCurrency(locale, languages, zone)).toBe(expected);
  });

  it('la devise choisie est retenue ; une valeur inconnue est ignorée', () => {
    storeCurrency('CHF');
    expect(storedCurrency()).toBe('CHF');
    localStorage.setItem('captivia.currency', 'XXX');
    expect(storedCurrency()).toBeNull();
    localStorage.clear();
  });
});

describe('montants', () => {
  it.each([
    ['fr', 'EUR', '12,5', 1250],
    ['fr', 'EUR', '12.50', 1250],
    ['fr', 'EUR', ' 1 234,50 ', 123450],
    ['fr', 'EUR', '1\u202f234', 123400],
    ['de', 'EUR', '1.234,50', 123450],
    ['de', 'EUR', '1.234', 123400],
    ['en', 'USD', '1,234.50', 123450],
    ['en', 'USD', '1,234', 123400],
    ['en', 'USD', '1,234,567', 123456700],
    ['de', 'CHF', '1’234.50', 123450],
    ['fr', 'EUR', ',5', 50],
    ['fr', 'EUR', '12,', 1200],
    ['fr', 'JPY', '1200', 1200],
    ['fr', 'KWD', '1,234', 1234],
    // En anglais la virgule sépare les milliers, même pour une devise à trois décimales.
    ['en', 'KWD', '1,234', 1_234_000],
    ['en', 'KWD', '1.234', 1234],
    // Un groupe de milliers ne commence jamais par zéro.
    ['de', 'KWD', '0.500', 500],
    ['en', 'KWD', '0,500', 500],
    // Le montant collé avec sa devise.
    ['fr', 'EUR', '12,50 €', 1250],
    ['en', 'USD', '$12.50', 1250],
    ['fr', 'CHF', 'CHF 12.50', 1250],
    // Une facture en roupies indonésiennes dépasse vite le million.
    ['en', 'IDR', '1500000', 1_500_000],
    // Calcul entier : 19,99 × 100 en virgule flottante vaudrait 1998,9999…
    ['fr', 'EUR', '19,99', 1999],
    ['fr', 'EUR', '1000000', 100_000_000],
  ])('%s %s « %s » → %i', (locale, currency, raw, cents) => {
    // 1 234 567,00 dépasse le plafond : la lecture est juste, la borne refuse.
    expect(parseAmount(raw, currency, locale)).toEqual(cents > 100_000_000 ? { error: 'outOfBounds' } : { cents });
  });

  it.each([
    ['fr', 'EUR', '', 'empty'],
    ['fr', 'EUR', 'douze', 'unreadable'],
    ['fr', 'EUR', '-5', 'unreadable'],
    ['fr', 'EUR', '1.2.3', 'unreadable'],
    ['fr', 'EUR', '1.23,45', 'unreadable'],
    // « 1.234 » en français : douze cents ou mille ? On demande plutôt que de deviner.
    ['fr', 'EUR', '1.234', 'decimals'],
    ['fr', 'JPY', '12,5', 'decimals'],
    ['de', 'EUR', '0.500', 'decimals'],
    ['de', 'EUR', '0.500.000', 'unreadable'],
    // Symbole d'une autre devise, ou au milieu du montant.
    ['fr', 'EUR', '$12', 'unreadable'],
    ['fr', 'EUR', '12€50', 'unreadable'],
    ['fr', 'EUR', '0', 'outOfBounds'],
    ['fr', 'EUR', '1000000,01', 'outOfBounds'],
  ])('%s %s « %s » refusé (%s)', (locale, currency, raw, error) => {
    expect(parseAmount(raw, currency, locale)).toEqual({ error });
  });

  it('un montant affiché pour être modifié se relit à l’identique dans chaque langue', () => {
    for (const locale of LOCALES) {
      for (const [currency, cents] of [['EUR', 1], ['EUR', 1250], ['EUR', 123456], ['EUR', 100_000_000], ['JPY', 1234], ['KWD', 1234], ['KWD', 12000]] as const) {
        expect([locale, currency, parseAmount(amountToInput(cents, currency, locale), currency, locale)]).toEqual([locale, currency, { cents }]);
      }
    }
  });

  it('un montant copié depuis l’app se recolle tel quel dans chaque langue', () => {
    for (const locale of LOCALES) {
      for (const [currency, cents] of [['EUR', 123450], ['CAD', 1234], ['USD', 1234], ['XOF', 12500], ['XPF', 500], ['CHF', 1250], ['JPY', 1200], ['BRL', 1234]] as const) {
        expect([locale, currency, parseAmount(formatMoney(cents, currency, locale), currency, locale)]).toEqual([locale, currency, { cents }]);
      }
    }
  });

  it('affichage : décimales de la devise', () => {
    expect(formatMoney(1234, 'EUR', 'fr')).toBe('12,34\u00a0€');
    expect(formatMoney(1234, 'JPY', 'en')).toBe('¥1,234');
    expect(formatMoney(1234, 'KWD', 'fr')).toMatch(/^1,234/);
    // Portugais du Portugal, pas du Brésil.
    expect(formatMoney(1234, 'EUR', 'pt')).toBe('12,34\u00a0€');
  });
});
