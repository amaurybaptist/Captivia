'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Button, Field, PremiumBadge, buttonClasses } from '@/components/ui';
import { dayKey } from '@/lib/dates';
import type { SheetEvent, SheetEventKind } from '@/lib/today';

const CATEGORIES = {
  visit: ['visit'],
  vaccine: ['vaccine', 'vaccineDue'],
  weighing: ['weighing'],
  health: ['health'],
  treatment: ['treatmentStart', 'treatmentEnd'],
  breeding: ['breeding'],
} satisfies Record<string, SheetEventKind[]>;

type Category = keyof typeof CATEGORIES;
export interface MedicalHistoryFilters {
  category: '' | Category;
  from: string;
  to: string;
  search: string;
}
export const EMPTY_MEDICAL_FILTERS: MedicalHistoryFilters = { category: '', from: '', to: '', search: '' };

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}

/** Filtre les entrées déjà accessibles au propriétaire, sans modifier ni masquer son carnet. */
export function filterMedicalHistory(events: SheetEvent[], filters: MedicalHistoryFilters): SheetEvent[] {
  const search = normalize(filters.search.trim());
  const kinds: readonly SheetEventKind[] | null = filters.category ? CATEGORIES[filters.category] : null;
  return events.filter((event) => {
    if (kinds && !kinds.includes(event.kind)) return false;
    const day = dayKey(event.date);
    if ((filters.from || filters.to) && !day) return false;
    if (day && ((filters.from && day < filters.from) || (filters.to && day > filters.to))) return false;
    return !search || normalize([event.title, event.detail].filter(Boolean).join(' ')).includes(search);
  });
}

export function MedicalFilters({ premium, filters, onChange }: { premium: boolean; filters: MedicalHistoryFilters; onChange: (filters: MedicalHistoryFilters) => void }) {
  const t = useTranslations('healthSpace.filters');
  if (!premium) return (
    <div className="mb-4 grid gap-2 rounded-card border border-line p-3">
      <div className="flex flex-wrap items-center gap-2 font-medium">{t('title')}<PremiumBadge label={t('premium')} /></div>
      <p className="m-0 text-ui text-ink-2">{t('teaser')}</p>
      <Link href="/parametres/abonnement" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>{t('upgrade')}</Link>
    </div>
  );
  return (
    <fieldset className="mb-4 grid gap-3 rounded-card border border-line p-3">
      <legend className="px-1 text-ui font-medium">{t('title')}</legend>
      <Field label={t('category')}>
        <select value={filters.category} onChange={(event) => onChange({ ...filters, category: event.target.value as MedicalHistoryFilters['category'] })}>
          <option value="">{t('all')}</option>
          {(Object.keys(CATEGORIES) as Category[]).map((category) => <option key={category} value={category}>{t(category)}</option>)}
        </select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('from')}><input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => onChange({ ...filters, from: event.target.value })} /></Field>
        <Field label={t('to')}><input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => onChange({ ...filters, to: event.target.value })} /></Field>
      </div>
      <Field label={t('search')}><input type="search" value={filters.search} onChange={(event) => onChange({ ...filters, search: event.target.value })} /></Field>
      <Button variant="quiet" size="sm" onClick={() => onChange(EMPTY_MEDICAL_FILTERS)}>{t('reset')}</Button>
    </fieldset>
  );
}
