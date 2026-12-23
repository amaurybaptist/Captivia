import { useLocale, useTranslations } from 'next-intl';
import type { ChecklistEntry } from '@/lib/habitat/studio/types';
import { formatQuantity } from './format';

/** Quantité d'une ligne de la liste (« 2 × 25 W »), ou `null` quand il en faut une seule sans mesure. */
export function useQuantityLabel() {
  const t = useTranslations('habitatStudio.units');
  const locale = useLocale();
  return (entry: Pick<ChecklistEntry, 'quantity' | 'count'>): string | null => {
    if (!entry.quantity) return entry.count && entry.count > 1 ? `${entry.count} ×` : null;
    const { unit } = entry.quantity;
    const label = unit === 'weeks' || unit === 'animals' || unit === 'months' ? t(unit) : unit === 'h' ? t('hoursPerDay') : unit === 'L/h' ? 'L/h' : unit;
    const text = formatQuantity(locale, entry.quantity, label);
    return entry.count && entry.count > 1 ? `${entry.count} × ${text}` : text;
  };
}
