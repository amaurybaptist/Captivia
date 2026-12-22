import { useLocale } from 'next-intl';
import { formatDay } from '@/lib/dates';

/**
 * Formateurs de dates de la fiche animal, alignés sur la frise et le bandeau de synthèse :
 * « 21 sept. 2026 » et « 8 oct. 2026, 14:00 » (jamais « 21/09/2026 »). Valeur absente : « — ».
 */
export function useFormatters() {
  const locale = useLocale();

  const formatDate = (value?: string | null): string => (value ? (formatDay(value, locale) ?? value) : '—');

  const formatDateTime = (value?: string | null): string => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
  };

  return { formatDate, formatDateTime };
}
