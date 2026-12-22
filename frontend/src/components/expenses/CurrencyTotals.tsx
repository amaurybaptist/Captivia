'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import BarChart from '@/components/charts/BarChart';
import { Card } from '@/components/ui';
import { currencyName, formatMoney, toUnits } from '@/lib/currencies';
import type { CurrencySummary } from '@/lib/expenses/api';
import { CategoryIcon, dayToDate, monthTitle } from './shared';

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid min-w-0 gap-0.5">
      <dt className="text-ui text-ink-2">{label}</dt>
      <dd className="m-0 font-mono text-h4 leading-tight font-semibold wrap-anywhere text-ink sm:text-h3">{value}</dd>
    </div>
  );
}

/** Totaux d'une devise : mois et année, douze mois en barres, répartition par catégorie. */
export default function CurrencyTotals({
  summary,
  year,
  month,
  current,
  named,
  breakdown,
}: {
  summary: CurrencySummary;
  year: number;
  month: number;
  /** Année en cours : le mois compte ; sinon seule l'année entière a un sens. */
  current: boolean;
  /** Plusieurs devises : chaque carte porte le nom de la sienne. */
  named: boolean;
  /** Répartition masquée quand une catégorie est déjà choisie. */
  breakdown: boolean;
}) {
  const t = useTranslations('expenses');
  const locale = useLocale();
  const titleId = useId();
  const { currency, yearCents, monthCents, twelveMonthsCents, months, byCategory, count } = summary;
  const money = (cents: number) => formatMoney(cents, currency, locale);
  const name = currencyName(currency, locale);
  const shortMonth = new Intl.DateTimeFormat(locale, { month: 'short' });
  const narrowMonth = new Intl.DateTimeFormat(locale, { month: 'narrow' });
  const longMonth = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const largest = Math.max(...months.map((m) => toUnits(m.cents, currency)), 0);
  const tick = new Intl.NumberFormat(locale, largest >= 100_000 ? { notation: 'compact' } : { maximumFractionDigits: largest < 5 ? 2 : 0 });
  const thisMonth = `${year}-${String(month).padStart(2, '0')}`;

  return (
    <Card as="section" aria-labelledby={titleId} className="grid content-start gap-5">
      <h2 id={titleId} className={named ? 'm-0 font-display text-h4 font-semibold text-ink' : 'sr-only'}>
        {named ? name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) : t('totals.title')}
      </h2>
      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
        {current ? <Figure label={monthTitle(thisMonth, locale)} value={money(monthCents)} /> : null}
        <Figure label={t('totals.year', { year })} value={money(yearCents)} />
        {current ? null : (
          <div className="self-end">
            <dt className="sr-only">{t('title')}</dt>
            <dd className="m-0 text-ui text-ink-2">{t('totals.count', { count })}</dd>
          </div>
        )}
      </dl>

      {twelveMonthsCents > 0 ? (
        <div className="grid gap-1">
          <BarChart
            bars={months.map((m) => ({
              key: m.month,
              value: toUnits(m.cents, currency),
              short: shortMonth.format(dayToDate(m.month)),
              narrow: narrowMonth.format(dayToDate(m.month)),
            }))}
            label={t('chart.label', { currency: name })}
            summary={t(current ? 'chart.lastTwelve' : 'chart.wholeYear', { total: money(twelveMonthsCents) })}
            formatTick={(value) => tick.format(value)}
            describe={(bar) => {
              const found = months.find((m) => m.month === bar.key);
              const value = money(found?.cents ?? 0);
              const detail = longMonth.format(dayToDate(bar.key));
              return { value, detail, text: `${detail}, ${value}` };
            }}
          />
          <details className="text-ui">
            <summary className="flex min-h-11 w-fit cursor-pointer items-center text-accent-text underline decoration-1 underline-offset-2">{t('chart.table')}</summary>
            <table className="w-full border-collapse border-t border-line text-left">
              <thead>
                <tr className="border-b border-line text-meta text-ink-2">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {t('chart.month')}
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    {t('form.amount')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...months].reverse().map((m) => (
                  <tr key={m.month} className="border-b border-line last:border-b-0">
                    <td className="py-2 pr-3">{longMonth.format(dayToDate(m.month))}</td>
                    <td className="py-2 text-right font-mono whitespace-nowrap">{money(m.cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      ) : null}

      {breakdown ? (
        <div className="grid gap-3">
          <h3 className="m-0 font-sans text-ui font-medium text-ink-2">{yearCents > 0 ? t('totals.byCategory', { year }) : t('totals.noneInYear', { year })}</h3>
          {yearCents > 0 ? (
            <ul className="m-0 grid list-none gap-3 p-0">
              {byCategory.map(({ category, cents }) => {
                const share = cents / yearCents;
                return (
                  <li key={category} className="grid gap-1">
                    <span className="flex items-center gap-2 text-ui">
                      <span className="text-ink-2">
                        <CategoryIcon category={category} size={16} />
                      </span>
                      <span className="min-w-0 flex-1">{t(`categories.${category}`)}</span>
                      <span className="font-mono whitespace-nowrap text-ink">{money(cents)}</span>
                      <span className="w-12 text-right font-mono whitespace-nowrap text-ink-2">{share < 0.01 ? `< ${percent.format(0.01)}` : percent.format(share)}</span>
                    </span>
                    <span aria-hidden="true" className="block h-2 overflow-hidden rounded-r-sm bg-sunken">
                      <span className="block h-full rounded-r-sm bg-accent" style={{ width: `${Math.max(share * 100, 0.75)}%` }} />
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
