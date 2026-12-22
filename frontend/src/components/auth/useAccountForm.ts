'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { focusField } from '@/lib/focus-error';
import { isPasswordIssueCode, PASSWORD_ERROR_CODES, passwordIssue } from '@/lib/password';
import { ACCEPT_TERMS_ID, AGE_CONFIRMED_ID } from './ConsentFields';

export interface AccountFormErrors {
  email?: string;
  password?: string;
  consent?: string;
  form?: string;
  /** 409 : l'adresse a déjà un compte, on propose de s'y connecter. */
  emailTaken?: boolean;
}

export const EMAIL_ID = 'email';
export const PASSWORD_ID = 'password';

/**
 * Champs et contrôles communs à l'inscription et à la conversion d'un invité : mêmes règles, mêmes
 * messages, et le focus sur le premier champ refusé.
 */
export function useAccountForm() {
  const t = useTranslations();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [errors, setErrors] = useState<AccountFormErrors>({});

  const show = (next: AccountFormErrors) => {
    setErrors(next);
    if (next.email) focusField(EMAIL_ID);
    else if (next.password) focusField(PASSWORD_ID);
    else if (next.consent) focusField(acceptTerms ? AGE_CONFIRMED_ID : ACCEPT_TERMS_ID);
  };

  /** Contrôle avant l'envoi ; affiche les erreurs et renvoie `false` s'il y en a. */
  const validate = (): boolean => {
    const next: AccountFormErrors = {};
    const trimmed = email.trim();
    if (!trimmed) next.email = t('auth.emailRequired');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) next.email = t('auth.emailInvalid');
    const issue = passwordIssue(password);
    if (issue) next.password = t(issue);
    if (!acceptTerms || !ageConfirmed) next.consent = t('auth.consentRequired');
    show(next);
    return Object.keys(next).length === 0;
  };

  /** Refus de l'API, posé sur le champ concerné quand il y en a un. */
  const showApiError = (err: unknown, fallback: string) => {
    if (err instanceof ApiError && err.status === 409) {
      show({ email: t('auth.emailAlreadyUsed'), emailTaken: true });
      return;
    }
    const message = t(errorKey(err, { codes: PASSWORD_ERROR_CODES, fallback }));
    show(err instanceof ApiError && isPasswordIssueCode(err.code) ? { password: message } : { form: message });
  };

  return {
    email, setEmail, password, setPassword, acceptTerms, setAcceptTerms, ageConfirmed, setAgeConfirmed,
    errors, setErrors, validate, showApiError,
  };
}
