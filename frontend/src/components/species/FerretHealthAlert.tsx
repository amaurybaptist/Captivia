'use client';

import { useTranslations } from 'next-intl';
import { Alert, ExternalLink } from '@/components/ui';

/** Applies to domestic ferrets only. Not a diagnosis, or advice to perform a procedure at home. */
export function FerretHealthAlert({ speciesId }: { speciesId: number | undefined }) {
  const t = useTranslations('species.ferretPrevention');
  if (speciesId !== 5282447) return null;
  return (
    <Alert severity="warning" title={t('title')}>
      <div className="grid gap-2">
        <p className="m-0 max-w-prose">{t('body')}</p>
        <p className="m-0 max-w-prose font-medium">{t('urgent')}</p>
        <p className="m-0">
          <ExternalLink href="https://www.msdvetmanual.com/exotic-and-laboratory-animals/ferrets/management-of-ferrets" className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-2">{t('source')}</ExternalLink>
        </p>
      </div>
    </Alert>
  );
}
