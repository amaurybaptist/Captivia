import type { ExpenseCategory } from './dto/expense.dto';

/** Somme d'une devise, d'un mois et d'une catégorie (une ligne du GROUP BY). */
export interface ExpenseBucket {
  currency: string;
  /** `YYYY-MM` */
  month: string;
  category: string;
  cents: number;
  count: number;
}

export interface CurrencySummary {
  currency: string;
  /** Total et nombre de dépenses de l'année demandée. */
  yearCents: number;
  count: number;
  /** Total du mois demandé. */
  monthCents: number;
  /** Total des douze mois de `months`. */
  twelveMonthsCents: number;
  /** Répartition de l'année, de la plus forte à la plus faible. */
  byCategory: { category: ExpenseCategory; cents: number; count: number }[];
  /** Douze mois consécutifs, du plus ancien au mois demandé ; 0 quand il n'y a rien. */
  months: { month: string; cents: number }[];
}

const monthKey = (year: number, monthIndex: number) =>
  new Date(Date.UTC(year, monthIndex, 1)).toISOString().slice(0, 7);

/** Les douze mois qui finissent en `year`-`month` (1 à 12). */
export function twelveMonths(year: number, month: number): string[] {
  return Array.from({ length: 12 }, (_, i) => monthKey(year, month - 12 + i));
}

/** Un résumé PAR devise : des montants de devises différentes ne sont jamais additionnés. */
export function summarizeExpenses(
  buckets: ExpenseBucket[],
  year: number,
  month: number,
): CurrencySummary[] {
  const window = twelveMonths(year, month);
  const current = monthKey(year, month - 1);
  const byCurrency = new Map<string, ExpenseBucket[]>();
  for (const bucket of buckets) {
    byCurrency.set(bucket.currency, [
      ...(byCurrency.get(bucket.currency) ?? []),
      bucket,
    ]);
  }

  return [...byCurrency]
    .map(([currency, rows]) => {
      const ofYear = rows.filter((r) => r.month.startsWith(`${year}-`));
      const sum = (list: ExpenseBucket[], key: 'cents' | 'count') =>
        list.reduce((total, row) => total + row[key], 0);
      const categories = [...new Set(ofYear.map((r) => r.category))];
      return {
        currency,
        yearCents: sum(ofYear, 'cents'),
        count: sum(ofYear, 'count'),
        monthCents: sum(
          rows.filter((r) => r.month === current),
          'cents',
        ),
        twelveMonthsCents: sum(
          rows.filter((r) => window.includes(r.month)),
          'cents',
        ),
        byCategory: categories
          .map((category) => {
            const list = ofYear.filter((r) => r.category === category);
            return {
              category: category as ExpenseCategory,
              cents: sum(list, 'cents'),
              count: sum(list, 'count'),
            };
          })
          .sort((a, b) => b.cents - a.cents),
        months: window.map((key) => ({
          month: key,
          cents: sum(
            rows.filter((r) => r.month === key),
            'cents',
          ),
        })),
      };
    })
    .sort((a, b) => b.count - a.count || a.currency.localeCompare(b.currency));
}
