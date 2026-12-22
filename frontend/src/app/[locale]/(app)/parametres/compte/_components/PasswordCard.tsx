'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { api, INVALID_PASSWORD_CODE } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { focusField } from '@/lib/focus-error';
import { isPasswordIssueCode, PASSWORD_ERROR_CODES, passwordIssue } from '@/lib/password';
import { syncExistingPushSubscription } from '@/lib/push-notifications';
import { PasswordField } from '@/components/auth/PasswordField';
import { Alert, Button, Card } from '@/components/ui';

const OPEN_ID = 'change-password';

/** Mot de passe : l'actuel, puis le nouveau. Les autres appareils sont déconnectés. */
export function PasswordCard({ onChanged }: { onChanged: () => void }) {
  const t = useTranslations();
  const { user, token, updateToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  const show = (found: typeof errors) => {
    setErrors(found);
    if (found.current) focusField('current-password');
    else if (found.next) focusField('new-password');
  };

  const close = () => {
    setOpen(false);
    setCurrent('');
    setNext('');
    setErrors({});
    focusField(OPEN_ID);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current) return show({ current: t('profile.currentPasswordRequired') });
    const issue = passwordIssue(next);
    if (issue) return show({ next: t(issue) });
    if (!token) return;
    setErrors({});
    setSaving(true);
    try {
      // Le backend ferme toutes les sessions et rend une nouvelle paire de jetons à cet appareil.
      const res = await api.changePassword(token, current, next);
      if (res?.accessToken) {
        updateToken(res.accessToken, res.refreshToken);
        // Il retire aussi les abonnements aux notifications : celui de ce navigateur est rétabli.
        void syncExistingPushSubscription(res.accessToken).catch(() => undefined);
      }
      close();
      setDone(true);
      onChanged();
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      const message = t(
        errorKey(err, {
          codes: {
            ...PASSWORD_ERROR_CODES,
            [INVALID_PASSWORD_CODE]: 'profile.currentPasswordWrong',
            TOO_MANY_ATTEMPTS: 'account.tooManyPasswords',
          },
          fallback: 'profile.changePasswordError',
        }),
      );
      if (code === INVALID_PASSWORD_CODE) show({ current: message });
      else if (isPasswordIssueCode(code)) show({ next: message });
      else show({ form: message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      as="section"
      title={t('common.password')}
      titleId="password-title"
      actions={
        open ? undefined : (
          <Button
            id={OPEN_ID}
            variant="secondary"
            size="sm"
            onClick={() => {
              setDone(false);
              setOpen(true);
              focusField('current-password');
            }}
          >
            {t('common.changePassword')}
          </Button>
        )
      }
    >
      {done ? (
        <Alert severity="info" title={t('common.passwordChanged')}>
          {t('account.passwordChangedText')}
        </Alert>
      ) : (
        <p className="m-0 text-ui text-ink-2">{t('account.passwordIntro')}</p>
      )}

      {open ? (
        <form onSubmit={submit} noValidate className="mt-5 grid max-w-md gap-4 border-t border-line pt-5">
          {/* Lu par les gestionnaires de mots de passe pour savoir quel compte mettre à jour. */}
          <input type="text" name="username" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
          <div className="grid gap-1">
            <PasswordField
              id="current-password"
              label={t('profile.currentPassword')}
              value={current}
              onChange={setCurrent}
              error={errors.current}
              autoComplete="current-password"
            />
            <Link
              href="/forgot-password"
              className="inline-flex min-h-11 items-center justify-self-start text-ui text-accent-text underline underline-offset-2"
            >
              {t('auth.forgotPassword')}
            </Link>
          </div>
          <PasswordField
            id="new-password"
            label={t('profile.newPassword')}
            hint={t('account.passwordRule')}
            value={next}
            onChange={setNext}
            error={errors.next}
            autoComplete="new-password"
          />
          {errors.form ? <Alert severity="urgent" title={errors.form} /> : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={saving}>
              {t('common.save')}
            </Button>
            <Button variant="quiet" onClick={close}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      ) : null}
    </Card>
  );
}

export default PasswordCard;
