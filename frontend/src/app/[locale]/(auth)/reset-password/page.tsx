'use client';

import { Suspense, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { api, ApiError } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { focusField } from '@/lib/focus-error';
import { useLinkToken } from '@/lib/link-token';
import { isPasswordIssueCode, PASSWORD_ERROR_CODES, passwordIssue } from '@/lib/password';
import { AuthFrame } from '@/components/auth/AuthFrame';
import { PasswordField } from '@/components/auth/PasswordField';
import { Alert, Button, Skeleton, SkeletonGroup, buttonClasses } from '@/components/ui';

function ResetPasswordForm() {
  const t = useTranslations();
  const token = useLinkToken();
  const { reloadUser } = useAuth();

  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState<'form' | 'saving' | 'done' | 'invalid'>(token ? 'form' : 'invalid');

  const refuse = (message: string) => {
    setFieldError(message);
    focusField('password');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldError('');
    const issue = passwordIssue(password);
    if (issue) return refuse(t(issue));
    if (!token) return;

    setStatus('saving');
    try {
      await api.resetPassword(token, password);
      // Toutes les sessions du compte sont closes. Si c'était celle de cet appareil, la relecture du
      // profil la referme ici aussi ; un autre compte ouvert n'est pas touché.
      void reloadUser();
      setStatus('done');
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === 'RESET_LINK_INVALID') return setStatus('invalid');
      setStatus('form');
      const message = t(errorKey(err, { codes: PASSWORD_ERROR_CODES, fallback: 'auth.forgotPasswordError' }));
      if (err instanceof ApiError && isPasswordIssueCode(err.code)) refuse(message);
      else setError(message);
    }
  };

  if (status === 'invalid') {
    return (
      <AuthFrame title={t('auth.resetInvalidHeading')} photo="rabbitStraw">
        <div className="grid gap-6">
          <Alert severity="warning" title={t('auth.resetPasswordInvalidLink')} />
          <Link href="/forgot-password" className={buttonClasses({ size: 'lg', fullWidth: true })}>
            {t('auth.resetRequestNew')}
          </Link>
        </div>
      </AuthFrame>
    );
  }

  if (status === 'done') {
    return (
      <AuthFrame title={t('auth.resetDoneHeading')} lead={t('auth.resetDoneLead')} photo="rabbitStraw">
        <div className="grid gap-6">
          {/* Le changement coupe aussi le lien du calendrier et les notifications. */}
          <Alert severity="info" title={t('auth.resetDoneSessions')}>
            {t('sessions.accessRevokedNotice')}
          </Alert>
          <Link href="/login" className={buttonClasses({ size: 'lg', fullWidth: true })}>
            {t('auth.loginButton')}
          </Link>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t('auth.resetHeading')} photo="rabbitStraw">
      <div className="grid gap-8">
        <form onSubmit={handleSubmit} noValidate className="grid gap-5">
          <PasswordField
            id="password"
            label={t('auth.newPasswordLabel')}
            hint={t('account.passwordRule')}
            error={fieldError || undefined}
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
          />

          {error && <Alert severity="urgent" title={error} />}

          <Button type="submit" size="lg" fullWidth loading={status === 'saving'}>
            {t('auth.resetPasswordSubmit')}
          </Button>
        </form>

        <p className="m-0 border-t border-line pt-6 text-ui text-ink-2">
          <Link href="/login" className="font-medium text-accent-text underline underline-offset-2">
            {t('auth.backToLogin')}
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}

function ResetPasswordFallback() {
  const t = useTranslations();
  return (
    <div className="cv-container py-12">
      <SkeletonGroup label={t('common.loading')} className="grid max-w-md gap-4">
        <Skeleton width="70%" height={36} />
        <Skeleton shape="block" height={44} />
        <Skeleton shape="block" height={44} />
      </SkeletonGroup>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetPasswordFallback />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
