'use client';

import { useEffect, useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { GUEST_UPGRADE_PATH, isGuestUser } from '@/lib/guest';
import { useNextPath, withNext } from '@/lib/return-path';
import { ParkedGuestResume } from '@/components/guest/ParkedGuestResume';
import { useStartGuest } from '@/components/guest/useStartGuest';
import { AccountFields } from '@/components/auth/AccountFields';
import { AuthFrame, OrDivider } from '@/components/auth/AuthFrame';
import { useAccountForm } from '@/components/auth/useAccountForm';
import { Alert, Button } from '@/components/ui';

export default function RegisterPage() {
  const t = useTranslations();
  const tGuest = useTranslations('guest');
  const locale = useLocale();
  const router = useRouter();
  const { login, user, isLoading } = useAuth();
  const next = useNextPath();
  const home = next ?? '/mes-animaux';
  const { start: startGuest, starting: guestStarting, error: guestError } = useStartGuest();
  const form = useAccountForm();
  const [loading, setLoading] = useState(false);

  // Session invité : créer un compte = convertir l'invité (données conservées), pas en ouvrir un autre.
  // Déjà connecté : rien à créer.
  useEffect(() => {
    if (isLoading || !user) return;
    router.replace(isGuestUser(user) ? withNext(GUEST_UPGRADE_PATH, next) : home);
  }, [isLoading, user, router, next, home]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.validate()) return;
    setLoading(true);
    try {
      const session = await api.register(form.email.trim(), form.password, locale, {
        acceptTerms: form.acceptTerms,
        ageConfirmed: form.ageConfirmed,
      });
      login(session.accessToken, session.user, session.refreshToken);
      router.push(home);
    } catch (err: unknown) {
      form.showApiError(err, 'auth.registerError');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame title={t('auth.registerHeading')} lead={t('auth.registerLead')} photo="budgerigars">
      <div className="grid gap-8">
        <form onSubmit={handleSubmit} noValidate className="grid gap-5">
          <AccountFields form={form} loginHref={withNext('/login', next)} />
          <Button type="submit" size="lg" fullWidth loading={loading}>
            {t('auth.registerSubmit')}
          </Button>
        </form>

        {/* Sans session : on peut commencer sans compte et convertir plus tard, sans perte. */}
        {!user && (
          <section aria-labelledby="register-guest-title" className="grid gap-4">
            <OrDivider label={t('common.or')} />
            <ParkedGuestResume onResumed={() => router.push(home)} />
            <div className="grid gap-1">
              <h2 id="register-guest-title" className="m-0 font-display text-h4 font-semibold text-ink">
                {t('auth.guestTitle')}
              </h2>
              <p className="m-0 text-ui text-ink-2">{t('auth.guestLead')}</p>
            </div>
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              loading={guestStarting}
              onClick={async () => {
                if (await startGuest()) router.push(home);
              }}
            >
              {guestStarting ? tGuest('entryStarting') : tGuest('entryTry')}
            </Button>
            {guestError && <Alert severity="urgent" title={guestError} />}
          </section>
        )}

        <p className="m-0 border-t border-line pt-6 text-ui text-ink-2">
          {t('auth.hasAccount')}{' '}
          <Link href={withNext('/login', next)} className="font-medium text-accent-text underline underline-offset-2">
            {t('auth.loginButton')}
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}
