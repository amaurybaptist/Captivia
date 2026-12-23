'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { emailIssue } from '@/lib/email';
import { focusField } from '@/lib/focus-error';
import { AuthFrame } from '@/components/auth/AuthFrame';
import { Alert, Button, Field } from '@/components/ui';
import { useEarlyText } from '@/lib/use-early-input';

export default function ForgotPasswordPage() {
  const t = useTranslations();
  const [email, setEmail] = useState('');
  useEarlyText('email', setEmail);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ email?: string; form?: string }>({});
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const issue = emailIssue(email);
    setErrors(issue ? { email: t(issue) } : {});
    if (issue) return focusField('email');
    setLoading(true);

    try {
      await api.forgotPassword(email.trim());
      setSentTo(email.trim());
    } catch (err: unknown) {
      setErrors({ form: t(errorKey(err, { fallback: 'auth.forgotPasswordError' })) });
      focusField('email');
    } finally {
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <AuthFrame title={t('auth.forgotSentHeading')} photo="rabbitStraw">
        <div className="grid gap-6">
          {/* Toujours le même message (l'API ne dit pas si le compte existe) ; l'adresse saisie se relit. */}
          <Alert severity="info" title={t('auth.forgotPasswordSentTo', { email: sentTo })}>
            {t('auth.forgotSpamHint')}
          </Alert>
          <Button variant="secondary" size="lg" fullWidth onClick={() => setSentTo(null)}>
            {t('auth.forgotOtherEmail')}
          </Button>
          <p className="m-0 border-t border-line pt-6 text-ui text-ink-2">
            <Link href="/login" className="font-medium text-accent-text underline underline-offset-2">
              {t('auth.backToLogin')}
            </Link>
          </p>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t('auth.forgotHeading')} lead={t('auth.forgotLead')} photo="rabbitStraw">
      <div className="grid gap-8">
        <form onSubmit={handleSubmit} noValidate className="grid gap-5">
          <Field label={t('auth.emailLabel')} id="email" error={errors.email}>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>

          {errors.form && <Alert severity="urgent" title={errors.form} />}

          <Button type="submit" size="lg" fullWidth loading={loading}>
            {t('auth.forgotPasswordSubmit')}
          </Button>
        </form>

        <p className="m-0 border-t border-line pt-6 text-ui text-ink-2">
          {t('auth.rememberedPassword')}{' '}
          <Link href="/login" className="font-medium text-accent-text underline underline-offset-2">
            {t('auth.backToLogin')}
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}
