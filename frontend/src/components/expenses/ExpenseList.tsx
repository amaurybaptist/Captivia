'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Pencil } from 'lucide-react';
import { formatMoney } from '@/lib/currencies';
import type { CurrencySummary, Expense } from '@/lib/expenses/api';
import { CategoryIcon, dayToDate, monthTitle } from './shared';

/** Dépenses rangées par mois, avec le total de chaque mois ; toucher une ligne l'ouvre. */
export default function ExpenseList({ expenses, currencies, onOpen }: { expenses: Expense[]; currencies: CurrencySummary[]; onOpen: (expense: Expense) => void }) {
  const t = useTranslations('expenses');
  const locale = useLocale();
  const dayFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const months = [...new Set(expenses.map((e) => e.spentAt.slice(0, 7)))];
  // Total du mois entier, calculé par l'API : juste même si la liste n'est pas toute chargée.
  const totalOf = (month: string) =>
    currencies.flatMap((c) => {
      const cents = c.months.find((m) => m.month === month)?.cents ?? 0;
      return cents > 0 ? [formatMoney(cents, c.currency, locale)] : [];
    });

  return (
    <div className="grid gap-6">
      {months.map((month) => (
        <section key={month} aria-label={monthTitle(month, locale)}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line-strong pb-2">
            <h3 className="m-0 font-sans text-body font-semibold text-ink">{monthTitle(month, locale)}</h3>
            <p className="m-0 font-mono text-ui text-ink-2">{totalOf(month).join(' · ')}</p>
          </div>
          <ul className="m-0 grid list-none divide-y divide-line p-0">
            {expenses
              .filter((e) => e.spentAt.startsWith(month))
              .map((expense) => {
                const category = t(`categories.${expense.category}`);
                const details = [dayFormat.format(dayToDate(expense.spentAt)), expense.label ? category : null, expense.animal?.name];
                return (
                  <li key={expense.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(expense)}
                      className="group -mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 py-2 text-left transition-colors hover:bg-sunken"
                    >
                      <span className="text-ink-2">
                        <CategoryIcon category={expense.category} />
                      </span>
                      <span className="grid min-w-0 flex-1">
                        <span className="sr-only">{t('form.editTitle')} </span>
                        <span className="wrap-anywhere text-ink">{expense.label ?? category}</span>
                        <span className="text-meta text-ink-2">{details.filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="shrink-0 font-mono whitespace-nowrap text-ink">{formatMoney(expense.amountCents, expense.currency, locale)}</span>
                      <Pencil size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-ink-3 group-hover:text-ink" />
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}
