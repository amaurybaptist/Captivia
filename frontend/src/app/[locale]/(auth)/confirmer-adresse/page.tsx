'use client';

import { useEffect, useRef, useState, Suspense } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useLinkToken } from '@/lib/link-token';
import { AuthFrame } from '@/components/auth/AuthFrame';
import { Alert, Button, Skeleton, SkeletonGroup, buttonClasses } from '@/components/ui';

type Status = 'confirming' | 'done' | 'already' | 'invalid' | 'taken' | 'unavailable';

const HEADINGS: Record<Status, string> = {
  confirming: 'pageTitle',
  done: 'doneHeading',
  already: 'doneHeading',
  invalid: 'invalidHeading',
  taken: 'takenHeading',
  unavailable: 'unavailableHeading',
};

function outcome(err: unknown): Status {
  if (!(err instanceof ApiError) || err.status >= 500 || err.status === 429) return 'unavailable';
  return err.code === 'EMAIL_TAKEN' ? 'taken' : 'invalid';
}

const DONE_KEY = 'captivia.emailChanged';

/** Résultat gardé pour l'onglet : rechargée, la page n'a plus de jeton et dirait que rien n'a changé. */
function storedResult(): string | null {
  try {
    return sessionStorage.getItem(DONE_KEY);
  } catch {
    return null;
  }
}

/** Lien reçu à la nouvelle adresse : le changement n'a lieu qu'ici, sans session nécessaire. */
function ConfirmEmailContent() {
  const t = useTranslations('emailChange');
  const tErrors = useTranslations('apiErrors');
  const token = useLinkToken();
  const { user, reloadUser } = useAuth();
  const [status, setStatus] = useState<Status>(token ? 'confirming' : 'invalid');
  const [email, setEmail] = useState('');
  const [attempt, setAttempt] = useState(0);
  const started = useRef(-1);

  useEffect(() => {
    const known = token ? null : storedResult();
    if (!known) return;
    /* eslint-disable react-hooks/set-state-in-effect -- stockage de l'onglet, absent au rendu serveur */
    setEmail(known);
    setStatus('already');
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [token]);

  useEffect(() => {
    if (!token || started.current === attempt) return;
    started.current = attempt;
    api
      .confirmEmailChange(token)
      .then((result) => {
        setEmail(result.email);
        setStatus(result.alreadyConfirmed ? 'already' : 'done');
        try {
          sessionStorage.setItem(DONE_KEY, result.email);
        } catch {
          // Stockage indisponible : seul un rechargement perdrait la confirmation.
        }
        void reloadUser();
      })
      .catch((err: unknown) => setStatus(outcome(err)));
  }, [token, attempt, reloadUser]);

  const confirmed = status === 'done' || status === 'already';

  return (
    <AuthFrame title={t(HEADINGS[status])} photo="cockatiels">
      <div className="grid gap-6">
        {status === 'confirming' ? (
          <p role="status" className="m-0 text-body text-ink-2">
            {t('confirming')}
          </p>
        ) : null}
        {confirmed ? (
          <Alert severity="info" title={t('doneText', { email })}>
            {status === 'done' ? t('doneSessions') : null}
          </Alert>
        ) : null}
        {status === 'invalid' ? <Alert severity="warning" title={t('invalidText')}>{t('invalidHelp')}</Alert> : null}
        {status === 'taken' ? <Alert severity="warning" title={t('takenText')}>{t('takenHelp')}</Alert> : null}
        {status === 'unavailable' ? (
          <>
            <Alert severity="warning" title={tErrors('unavailable')} />
            <Button
              size="lg"
              fullWidth
              onClick={() => {
                setStatus('confirming');
                setAttempt((n) => n + 1);
              }}
            >
              {t('retry')}
            </Button>
          </>
        ) : null}
        {status !== 'confirming' && status !== 'unavailable' ? (
          <Link
            href={!user ? '/login' : confirmed ? '/mes-animaux' : '/parametres/compte'}
            className={buttonClasses({ size: 'lg', fullWidth: true })}
          >
            {!user ? t('goToLogin') : confirmed ? t('goToApp') : t('goToAccount')}
          </Link>
        ) : null}
      </div>
    </AuthFrame>
  );
}

function ConfirmEmailFallback() {
  const t = useTranslations('emailChange');
  return (
    <div className="cv-container py-12">
      <SkeletonGroup label={t('confirming')} className="grid max-w-md gap-4">
        <Skeleton width="70%" height={36} />
        <Skeleton shape="block" height={56} />
      </SkeletonGroup>
    </div>
  );
}

export default function ConfirmEmailPage() {
  return (
    <Suspense fallback={<ConfirmEmailFallback />}>
      <ConfirmEmailContent />
    </Suspense>
  );
}
