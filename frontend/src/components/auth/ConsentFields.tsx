'use client';

import { useTranslations } from 'next-intl';
import { NewTabPageLink } from '@/components/NewTabPageLink';

export interface ConsentFieldsProps {
  acceptTerms: boolean;
  onAcceptTerms: (value: boolean) => void;
  ageConfirmed: boolean;
  onAgeConfirmed: (value: boolean) => void;
  /** Affiché quand une case manque. */
  error?: string;
}

export const ACCEPT_TERMS_ID = 'acceptTerms';
export const AGE_CONFIRMED_ID = 'ageConfirmed';
const ERROR_ID = 'consent-error';

/** Conditions et âge : deux cases distinctes, jamais cochées d'avance (inscription et conversion invité). */
export function ConsentFields({ acceptTerms, onAcceptTerms, ageConfirmed, onAgeConfirmed, error }: ConsentFieldsProps) {
  const t = useTranslations('auth');
  const legalLink = (href: string) => {
    const LegalLink = (chunks: React.ReactNode) => (
      <NewTabPageLink href={href} className="text-accent-text underline underline-offset-2">
        {chunks}
      </NewTabPageLink>
    );
    return LegalLink;
  };
  const box = (id: string, checked: boolean, onChange: (value: boolean) => void) => (
    <input
      type="checkbox"
      id={id}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      aria-invalid={error && !checked ? true : undefined}
      aria-describedby={error && !checked ? ERROR_ID : undefined}
      className="mt-0.5 shrink-0"
    />
  );
  const row = 'flex min-h-11 cursor-pointer items-start gap-3 py-2.5 text-ui text-ink';

  return (
    <fieldset className="m-0 grid border-0 p-0">
      <legend className="sr-only">{t('consentLegend')}</legend>
      <label htmlFor={ACCEPT_TERMS_ID} className={row}>
        {box(ACCEPT_TERMS_ID, acceptTerms, onAcceptTerms)}
        <span>{t.rich('acceptTermsLabel', { terms: legalLink('/cgu'), privacy: legalLink('/confidentialite') })}</span>
      </label>
      <label htmlFor={AGE_CONFIRMED_ID} className={row}>
        {box(AGE_CONFIRMED_ID, ageConfirmed, onAgeConfirmed)}
        <span>{t('ageConfirmLabel')}</span>
      </label>
      {error ? (
        <p id={ERROR_ID} className="m-0 mt-1 text-meta font-medium text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

export default ConsentFields;
