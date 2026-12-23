'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { rememberLoginEmail } from '@/lib/login-email';
import { Alert, Field } from '@/components/ui';
import { ConsentFields } from './ConsentFields';
import { PasswordField } from './PasswordField';
import { EMAIL_ID, PASSWORD_ID, type useAccountForm } from './useAccountForm';

/** Adresse, mot de passe, conditions et âge : les champs d'un nouveau compte (`useAccountForm`). */
export function AccountFields({ form, loginHref }: { form: ReturnType<typeof useAccountForm>; loginHref: string }) {
  const t = useTranslations();
  return (
    <>
      <div className="grid gap-2">
        <Field label={t('auth.emailLabel')} id={EMAIL_ID} error={form.errors.email}>
          <input
            type="email"
            name="email"
            value={form.email}
            onChange={(e) => form.setEmail(e.target.value)}
            maxLength={254}
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
          />
        </Field>
        {form.errors.emailTaken ? (
          <Link
            href={loginHref}
            onClick={() => rememberLoginEmail(form.email.trim())}
            className="inline-flex min-h-11 items-center justify-self-start text-ui font-medium text-accent-text underline underline-offset-2"
          >
            {t('auth.emailTakenLogin')}
          </Link>
        ) : null}
      </div>

      <PasswordField
        id={PASSWORD_ID}
        label={t('auth.passwordLabel')}
        hint={t('account.passwordRule')}
        error={form.errors.password}
        value={form.password}
        onChange={form.setPassword}
        autoComplete="new-password"
      />

      <ConsentFields
        acceptTerms={form.acceptTerms}
        onAcceptTerms={form.setAcceptTerms}
        ageConfirmed={form.ageConfirmed}
        onAgeConfirmed={form.setAgeConfirmed}
        error={form.errors.consent}
      />

      {form.errors.form ? <Alert severity="urgent" title={form.errors.form} /> : null}
    </>
  );
}

export default AccountFields;
