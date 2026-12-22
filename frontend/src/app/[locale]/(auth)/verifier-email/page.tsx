'use client';

import { useEffect, useRef, useState, Suspense } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { isGuestUser } from '@/lib/guest';
import { useLinkToken } from '@/lib/link-token';
import { RESEND_MESSAGES, useResendVerification } from '@/components/account/useResendVerification';
import { AuthFrame } from '@/components/auth/AuthFrame';
import { Alert, Button, Skeleton, SkeletonGroup, buttonClasses } from '@/components/ui';

/** `unavailable` : l'API n'a pas répondu, le lien reste bon et peut être réessayé. */
type Status = 'verifying' | 'success' | 'already' | 'invalid' | 'missing' | 'unavailable';

const HEADINGS: Record<Status, string> = {
  verifying: 'pageTitle',
  success: 'headingSuccess',
  already: 'headingAlready',
  invalid: 'headingFailed',
  missing: 'headingFailed',
  unavailable: 'headingUnavailable',
};

/** W2-04 — page d'atterrissage du lien de vérification d'e-mail. */
function VerifyEmailContent() {
  const t = useTranslations('emailVerification');
  const tErrors = useTranslations('apiErrors');
  const token = useLinkToken();
  const { user, reloadUser } = useAuth();
  const { state: resendState, resend } = useResendVerification();
  const [result, setStatus] = useState<Status>(token ? 'verifying' : 'missing');
  const [attempt, setAttempt] = useState(0);
  const started = useRef(-1);

  useEffect(() => {
    // Un appel par essai (StrictMode monte deux fois en développement ; le lien est à usage unique).
    if (!token || started.current === attempt) return;
    started.current = attempt;
    api
      .verifyEmail(token)
      .then((answer) => {
        setStatus(answer?.alreadyVerified ? 'already' : 'success');
        // Le lien peut concerner un AUTRE compte que celui ouvert ici : on relit le profil au lieu de
        // forcer `emailVerified`.
        void reloadUser();
      })
      .catch((err: unknown) => {
        setStatus(err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 429 ? 'invalid' : 'unavailable');
      });
  }, [token, attempt, reloadUser]);

  // Page rechargée après coup : le jeton n'est plus dans l'adresse, mais le résultat est acquis.
  const status = result === 'missing' && user?.emailVerified ? 'already' : result;
  const failed = status === 'invalid' || status === 'missing';
  const canResend = failed && user && !isGuestUser(user) && user.emailVerified === false;
  const resendMessage = RESEND_MESSAGES[resendState];

  return (
    <AuthFrame title={t(HEADINGS[status])} lead={status === 'success' ? t('leadSuccess') : undefined} photo="cockatiels">
      <div className="grid gap-6">
        {status === 'verifying' ? (
          <p role="status" className="m-0 text-body text-ink-2">
            {t('verifying')}
          </p>
        ) : null}
        {status === 'success' ? <Alert severity="info" title={t('success')} /> : null}
        {status === 'already' ? <Alert severity="info" title={t('already')} /> : null}
        {failed ? (
          <Alert severity="warning" title={status === 'missing' ? t('missingToken') : t('invalid')}>
            {user && user.emailVerified ? t('alreadyThisAccount') : canResend ? null : t('invalidHelp')}
          </Alert>
        ) : null}
        {status === 'unavailable' ? (
          <>
            <Alert severity="warning" title={tErrors('unavailable')} />
            <Button
              size="lg"
              fullWidth
              onClick={() => {
                setStatus('verifying');
                setAttempt((n) => n + 1);
              }}
            >
              {t('retry')}
            </Button>
          </>
        ) : null}
        {canResend ? (
          <div className="grid gap-3">
            <Button size="lg" fullWidth loading={resendState === 'sending'} disabled={resendState === 'sent'} onClick={resend}>
              {t('resendNew')}
            </Button>
            {resendMessage ? (
              <p role="status" className="m-0 text-ui text-ink">
                {t(resendMessage)}
              </p>
            ) : null}
          </div>
        ) : null}
        {status !== 'verifying' && status !== 'unavailable' ? (
          <Link
            href={user ? '/mes-animaux' : '/login'}
            className={buttonClasses({ size: 'lg', fullWidth: true, variant: canResend ? 'secondary' : 'primary' })}
          >
            {user ? t('goToApp') : t('goToLogin')}
          </Link>
        ) : null}
      </div>
    </AuthFrame>
  );
}

function VerifyEmailFallback() {
  const t = useTranslations('emailVerification');
  return (
    <div className="cv-container py-12">
      <SkeletonGroup label={t('verifying')} className="grid max-w-md gap-4">
        <Skeleton width="70%" height={36} />
        <Skeleton shape="block" height={56} />
      </SkeletonGroup>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<VerifyEmailFallback />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
