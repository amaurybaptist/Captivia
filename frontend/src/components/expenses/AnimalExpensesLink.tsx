'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { Link } from '@/i18n/navigation';
import { Card, Skeleton, buttonClasses } from '@/components/ui';
import { formatMoney } from '@/lib/currencies';
import { getExpensesSummary, type ExpensesSummary } from '@/lib/expenses/api';

/** « Dépenses » dans la fiche d'un animal : total de l'année, un par devise, et accès à la page. */
export default function AnimalExpensesLink({ animalId, name }: { animalId: string; name: string }) {
  const t = useTranslations('expenses');
  const locale = useLocale();
  const { token } = useAuth();
  const [loaded, setLoaded] = useState<{ animalId: string; summary: ExpensesSummary | null } | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const now = new Date();
    getExpensesSummary(token, { animalId, year: now.getFullYear() }, now.getMonth() + 1)
      .catch(() => null) // La fiche reste entière : la carte garde son lien, sans total.
      .then((summary) => {
        if (!cancelled) setLoaded({ animalId, summary });
      });
    return () => {
      cancelled = true;
    };
  }, [animalId, token]);

  const ready = loaded?.animalId === animalId;
  const summary = ready ? loaded.summary : null;
  const totals = summary?.currencies.filter((c) => c.yearCents > 0) ?? [];

  return (
    <Card
      as="section"
      title={t('title')}
      titleId="animal-expenses-title"
      actions={
        <Link href={`/depenses?animal=${encodeURIComponent(animalId)}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          {t(totals.length > 0 ? 'card.open' : 'card.add')}
        </Link>
      }
    >
      {!ready ? (
        <Skeleton width="50%" />
      ) : summary && totals.length > 0 ? (
        <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="text-ui text-ink-2">{t('totals.year', { year: summary.year })}</span>
          <span className="font-mono text-ink">{totals.map((c) => formatMoney(c.yearCents, c.currency, locale)).join(' · ')}</span>
        </p>
      ) : (
        <p className="m-0 text-ui text-ink-2">{t('card.empty', { name })}</p>
      )}
    </Card>
  );
}
