import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  CreateExpenseDto,
  EXPENSE_CATEGORIES,
  UpdateExpenseDto,
} from './dto/expense.dto';
import { CURRENCY_CODES, CURRENCY_DECIMALS } from './currencies';
import {
  type ExpenseBucket,
  summarizeExpenses,
  twelveMonths,
} from './expenses-summary';

const VALID = {
  amountCents: 1234,
  currency: 'EUR',
  category: 'food',
  spentAt: '2026-10-01',
};
const invalid = (
  change: object,
  Dto: typeof CreateExpenseDto | typeof UpdateExpenseDto = CreateExpenseDto,
) =>
  validateSync(
    plainToInstance(
      Dto,
      Dto === CreateExpenseDto ? { ...VALID, ...change } : change,
    ),
  ).map((error) => error.property);

describe('Dépenses : validation', () => {
  it('identifiant et date de saisie : absents ou valides, jamais null', () => {
    expect(invalid({ id: null })).toEqual(['id']);
    expect(invalid({ createdAt: null })).toEqual(['createdAt']);
    expect(invalid({ animalId: 'a\0b' })).toEqual(['animalId']);
    expect(
      plainToInstance(CreateExpenseDto, { ...VALID, label: 'a\0b' }).label,
    ).toBe('a b');
  });

  it.each([0, -5, 12.5, '1234', 100_000_001, null, undefined])(
    'montant %p refusé',
    (amountCents) => {
      expect(invalid({ amountCents })).toEqual(['amountCents']);
    },
  );

  it.each(['eur', 'EURO', 'ZZZ', '', null])('devise %p refusée', (currency) => {
    expect(invalid({ currency })).toEqual(['currency']);
  });

  it('jour civil réel, entre 2000 et demain (UTC)', () => {
    const inDays = (n: number) =>
      new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    for (const spentAt of [inDays(0), inDays(1), '2000-01-01']) {
      expect(invalid({ spentAt })).toEqual([]);
    }
    for (const spentAt of [
      inDays(2),
      '1999-12-31',
      '2026-02-30',
      '2026-10-01T10:00:00Z',
      '01/10/2026',
    ]) {
      expect(invalid({ spentAt })).toEqual(['spentAt']);
    }
  });

  it('libellé : une ligne, 120 caractères, vide → null', () => {
    expect(
      plainToInstance(CreateExpenseDto, { label: ' Foin \n de  Crau ' }).label,
    ).toBe('Foin de Crau');
    expect(plainToInstance(CreateExpenseDto, { label: '  ' }).label).toBeNull();
    expect(invalid({ label: 'a'.repeat(121) })).toEqual(['label']);
  });

  it('modification : champs absents acceptés, `null` refusé pour un champ exigé', () => {
    expect(invalid({}, UpdateExpenseDto)).toEqual([]);
    expect(invalid({ animalId: null, label: null }, UpdateExpenseDto)).toEqual(
      [],
    );
    expect(invalid({ amountCents: null }, UpdateExpenseDto)).toEqual([
      'amountCents',
    ]);
  });

  it('devises : codes ISO uniques, 0, 2 ou 3 décimales', () => {
    expect(CURRENCY_CODES.every((code) => /^[A-Z]{3}$/.test(code))).toBe(true);
    expect(CURRENCY_DECIMALS).toMatchObject({ EUR: 2, JPY: 0, KWD: 3 });
    expect(EXPENSE_CATEGORIES).toHaveLength(8);
  });
});

describe('Dépenses : totaux', () => {
  const row = (
    currency: string,
    month: string,
    category: string,
    cents: number,
  ): ExpenseBucket => ({ currency, month, category, cents, count: 1 });

  it('douze mois consécutifs, à cheval sur deux années', () => {
    const months = twelveMonths(2026, 3);
    expect(months).toHaveLength(12);
    expect([months[0], months[8], months[9], months[11]]).toEqual([
      '2025-04',
      '2025-12',
      '2026-01',
      '2026-03',
    ]);
  });

  it('un résumé par devise : 10 € et 10 CHF ne font jamais 20', () => {
    const summary = summarizeExpenses(
      [
        row('EUR', '2026-03', 'food', 1000),
        row('EUR', '2026-01', 'vet', 5500),
        row('EUR', '2026-01', 'food', 500),
        // 2025 : dans les douze mois, hors du total de l'année.
        row('EUR', '2025-12', 'vet', 9900),
        row('CHF', '2026-03', 'food', 1000),
      ],
      2026,
      3,
    );
    expect(summary.map((s) => s.currency)).toEqual(['EUR', 'CHF']);
    const [eur, chf] = summary;
    expect(eur).toMatchObject({
      yearCents: 7000,
      monthCents: 1000,
      twelveMonthsCents: 16900,
      count: 3,
      byCategory: [
        { category: 'vet', cents: 5500, count: 1 },
        { category: 'food', cents: 1500, count: 2 },
      ],
    });
    expect(eur.months.find((m) => m.month === '2025-12')?.cents).toBe(9900);
    expect(eur.months.find((m) => m.month === '2026-02')?.cents).toBe(0);
    expect(chf).toMatchObject({ yearCents: 1000, monthCents: 1000 });
  });
});
