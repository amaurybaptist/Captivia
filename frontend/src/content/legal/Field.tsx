import { useTranslations } from 'next-intl';
import { isLegalPending } from '@/lib/legal';

/** Valeur issue de `LEGAL` ; une information que l'éditeur n'a pas encore donnée le dit, dans la langue du visiteur. */
export function Field({ value }: { value: string | number }) {
  const t = useTranslations('legal');
  if (isLegalPending(value)) return <em className="text-ink-2">{t('pendingValue')}</em>;
  return <>{value}</>;
}
