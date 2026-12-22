'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { emailIssue } from '@/lib/email';
import { focusField } from '@/lib/focus-error';
import { isPasswordIssueCode, PASSWORD_ERROR_CODES, passwordIssue } from '@/lib/password';
import { useEarlyCheck, useEarlyText } from '@/lib/use-early-input';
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
  useEarlyText(EMAIL_ID, setEmail);
  useEarlyText(PASSWORD_ID, setPassword);
  useEarlyCheck(ACCEPT_TERMS_ID, setAcceptTerms);
  useEarlyCheck(AGE_CONFIRMED_ID, setAgeConfirmed);

  const show = (next: AccountFormErrors) => {
    setErrors(next);
    if (next.email) focusField(EMAIL_ID);
    else if (next.password) focusField(PASSWORD_ID);
    else if (next.consent) focusField(acceptTerms ? AGE_CONFIRMED_ID : ACCEPT_TERMS_ID);
  };

  /** Contrôle avant l'envoi ; affiche les erreurs et renvoie `false` s'il y en a. */
  const validate = (): boolean => {
    const next: AccountFormErrors = {};
    const wrongEmail = emailIssue(email);
    if (wrongEmail) next.email = t(wrongEmail);
    const wrongPassword = passwordIssue(password);
    if (wrongPassword) next.password = t(wrongPassword);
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
    // Le reste est déjà contrôlé avant l'envoi : une 400 sans code vise l'adresse, plus stricte côté API.
    if (err instanceof ApiError && err.status === 400 && !err.code) {
      show({ email: t('auth.emailInvalid') });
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
