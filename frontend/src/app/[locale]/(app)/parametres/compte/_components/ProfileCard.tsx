'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth, type User } from '@/contexts/AuthContext';
import { api, INVALID_PASSWORD_CODE } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { emailIssue } from '@/lib/email';
import { focusField } from '@/lib/focus-error';
import { isGuestUser } from '@/lib/guest';
import { useChangeLanguage } from '@/lib/use-change-language';
import { languageNames } from '@/components/LanguageSelector';
import { RESEND_MESSAGES, useResendVerification } from '@/components/account/useResendVerification';
import { PasswordField } from '@/components/auth/PasswordField';
import { Alert, Badge, Button, Card, Field } from '@/components/ui';
import type { Locale } from '../../../../../../../i18n/routing';

const OPEN_ID = 'change-email';
const LOCALES = Object.keys(languageNames) as Locale[];

/** Nouvelle adresse : rien ne change tant que le lien reçu n'est pas ouvert. */
function ChangeEmailForm({ onSent, onCancel }: { onSent: (email: string) => void; onCancel: () => void }) {
  const t = useTranslations();
  const { token } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [sending, setSending] = useState(false);

  const show = (next: typeof errors) => {
    setErrors(next);
    if (next.email) focusField('new-email');
    else if (next.password) focusField('email-password');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    const issue = emailIssue(trimmed);
    if (issue) return show({ email: t(issue) });
    if (!password) return show({ password: t('profile.currentPasswordRequired') });
    if (!token) return;
    setErrors({});
    setSending(true);
    try {
      const { pendingEmail } = await api.changeEmail(token, trimmed, password);
      onSent(pendingEmail);
    } catch (err) {
      const code = (err as { code?: string }).code;
      const message = t(
        errorKey(err, {
          codes: {
            [INVALID_PASSWORD_CODE]: 'account.modalWrongPassword',
            SAME_EMAIL: 'emailChange.sameEmail',
            EMAIL_CHANGE_LIMIT: 'emailChange.tooMany',
            TOO_MANY_ATTEMPTS: 'account.tooManyPasswords',
          },
          statuses: { 400: 'auth.emailInvalid' },
        }),
      );
      if (code === INVALID_PASSWORD_CODE) show({ password: message });
      else if (code === 'SAME_EMAIL' || (err as { status?: number }).status === 400) show({ email: message });
      else show({ form: message });
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="mt-5 grid max-w-md gap-4 border-t border-line pt-5">
      <h3 className="m-0 text-body font-semibold text-ink">{t('emailChange.title')}</h3>
      <Field label={t('emailChange.newEmail')} hint={t('emailChange.newEmailHint')} error={errors.email} id="new-email">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
        />
      </Field>
      <PasswordField
        id="email-password"
        label={t('profile.currentPassword')}
        value={password}
        onChange={setPassword}
        error={errors.password}
        autoComplete="current-password"
      />
      {errors.form ? <Alert severity="urgent" title={errors.form} /> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={sending}>
          {t('emailChange.submit')}
        </Button>
        <Button variant="quiet" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

/** Langue : l'écran, et tout ce que le compte envoie (e-mails, notifications, calendrier). */
function LanguageField({ user }: { user: User }) {
  const t = useTranslations('account');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;
  const { changeLanguage, saving } = useChangeLanguage({ confirm: true });
  const { token, saveUser } = useAuth();
  const [syncing, setSyncing] = useState(false);
  const [syncFailed, setSyncFailed] = useState(false);
  const accountLocale = LOCALES.includes(user.locale as Locale) ? (user.locale as Locale) : null;
  const differs = accountLocale !== null && accountLocale !== locale;
  /** « allemand », « German » : le nom de la langue, écrit dans celle de la page. */
  const nameOf = (code: Locale) => new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? languageNames[code];

  const sync = async () => {
    if (!token) return;
    setSyncing(true);
    setSyncFailed(false);
    try {
      saveUser(await api.updateProfile(token, { locale }));
    } catch {
      setSyncFailed(true);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="grid gap-3">
      <Field label={tCommon('language')} hint={t('languageHint')} id="account-locale" className="sm:max-w-xs">
        <select value={locale} disabled={saving} onChange={(e) => void changeLanguage(e.target.value as Locale)}>
          {LOCALES.map((code) => (
            <option key={code} value={code}>
              {languageNames[code]}
            </option>
          ))}
        </select>
      </Field>
      {differs ? (
        <Alert
          severity="info"
          title={t('languageDiffers', { language: nameOf(accountLocale) })}
          action={
            <Button variant="secondary" size="sm" wrap loading={syncing} onClick={sync}>
              {t('languageSync', { language: nameOf(locale) })}
            </Button>
          }
        >
          {syncFailed ? <span role="alert">{t('languageSyncError')}</span> : null}
        </Alert>
      ) : null}
    </div>
  );
}

export function ProfileCard({ user }: { user: User }) {
  const t = useTranslations();
  const locale = useLocale();
  const guest = isGuestUser(user);
  const [changing, setChanging] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const { state: resendState, resend } = useResendVerification();
  const resendMessage = RESEND_MESSAGES[resendState];

  const created = user.createdAt ? new Date(user.createdAt) : null;
  /** Absente des anciens profils en cache : la ligne est alors masquée, jamais « - ». */
  const memberSince =
    created && !Number.isNaN(created.getTime()) ? new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(created) : null;

  return (
    <Card
      as="section"
      title={t('account.profileTitle')}
      titleId="profile-title"
      actions={
        guest || changing ? undefined : (
          <Button
            id={OPEN_ID}
            variant="secondary"
            size="sm"
            onClick={() => {
              setPending(null);
              setChanging(true);
              focusField('new-email');
            }}
          >
            {t('emailChange.open')}
          </Button>
        )
      }
    >
      <dl className="m-0 grid gap-4 text-ui sm:grid-cols-2 sm:gap-x-6">
        <div className="grid min-w-0 content-start gap-1">
          <dt className="text-ink-2">{t('common.email')}</dt>
          <dd className="m-0 grid justify-items-start gap-2 text-body text-ink">
            <span className="max-w-full wrap-anywhere">{user.email ?? t('guest.accountNoEmail')}</span>
            {!guest && user.emailVerified !== undefined ? (
              <Badge tone={user.emailVerified ? 'ok' : 'warn'} dot>
                {t(user.emailVerified ? 'account.emailVerified' : 'account.emailUnverified')}
              </Badge>
            ) : null}
            {/* Pendant un changement d'adresse, un seul « Envoyer le lien » : celui de la nouvelle. */}
            {!guest && user.emailVerified === false && !changing ? (
              <Button variant="secondary" size="sm" onClick={resend} loading={resendState === 'sending'} disabled={resendState === 'sent'}>
                {t('emailVerification.bannerResend')}
              </Button>
            ) : null}
            {resendMessage ? (
              <p role="status" className="m-0 text-ui text-ink-2">
                {t(`emailVerification.${resendMessage}`)}
              </p>
            ) : null}
          </dd>
        </div>
        {memberSince ? (
          <div className="grid content-start gap-1">
            <dt className="text-ink-2">{t(guest ? 'account.guestSince' : 'common.memberSince')}</dt>
            <dd className="m-0 font-mono text-body text-ink">{memberSince}</dd>
          </div>
        ) : null}
      </dl>

      {pending ? (
        <Alert severity="info" className="mt-5" title={t('emailChange.sentTitle', { email: pending })}>
          {t('emailChange.sentText')}
        </Alert>
      ) : null}
      {changing ? (
        <ChangeEmailForm
          onCancel={() => {
            setChanging(false);
            focusField(OPEN_ID);
          }}
          onSent={(email) => {
            setChanging(false);
            setPending(email);
            focusField(OPEN_ID);
          }}
        />
      ) : null}

      <div className="mt-5 border-t border-line pt-5">
        <LanguageField user={user} />
      </div>
    </Card>
  );
}

export default ProfileCard;
