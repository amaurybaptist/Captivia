'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { AnimalSilhouette, Button, EmptyState, buttonClasses } from '@/components/ui';

/** Fiche introuvable (sans `onRetry`) ou momentanément illisible. */
export function SheetProblem({ onRetry }: { onRetry?: () => void }) {
  const t = useTranslations();
  return (
    <div className="cv-container py-6 sm:py-8">
      <EmptyState
        size="page"
        headingLevel={1}
        title={onRetry ? t('species.errorTitle') : t('species.notFoundTitle')}
        benefit={onRetry ? t('species.errorBenefit') : t('species.notFoundBenefit')}
        illustration={<AnimalSilhouette kind="other" size={64} />}
        action={
          onRetry ? (
            <Button onClick={onRetry}>{t('common.retry')}</Button>
          ) : (
            <Link href="/especes" className={buttonClasses()}>
              {t('species.searchAnother')}
            </Link>
          )
        }
      />
    </div>
  );
}

export default SheetProblem;
