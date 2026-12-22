'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Button, Card, buttonClasses } from '@/components/ui';
import { useAuthHref } from '@/lib/return-path';
import { SessionEndNotice, useSessionEnd } from '@/components/account/SessionEndNotice';
import { ParkedGuestResume } from './ParkedGuestResume';
import { useStartGuest } from './useStartGuest';

export interface GuestEntryProps {
  /** Appelé une fois la session invité ouverte (ex. rester sur la page courante). */
  onStarted?: () => void;
  className?: string;
}

/**
 * Accueil d'une page de l'app pour un visiteur sans session : « Essayer sans compte » (crée la
 * session invité, sans e-mail ni mot de passe) ou « J'ai déjà un compte ». Remplace la
 * redirection vers la connexion : l'app s'utilise tout de suite.
 *
 * Une session vient de prendre fin : la personne a déjà un compte, « Se connecter » passe devant et la
 * raison est dite, au lieu de l'accueil d'un nouveau venu.
 */
export function GuestEntry({ onStarted, className }: GuestEntryProps) {
  const t = useTranslations('guest');
  const { start, starting, error } = useStartGuest();
  const loginLink = useAuthHref('/login');
  const registerLink = useAuthHref('/register');
  const ended = useSessionEnd();
  const returning = ended !== null && !ended.guest;

  const tryButton = (
    <Button
      size="lg"
      variant={returning ? 'secondary' : 'primary'}
      loading={starting}
      onClick={async () => {
        if (await start()) onStarted?.();
      }}
    >
      {starting ? t('entryStarting') : t('entryTry')}
    </Button>
  );
  const loginButton = (
    <Link href={loginLink} className={buttonClasses({ variant: returning ? 'primary' : 'secondary', size: 'lg' })}>
      {returning ? t('entryLoginAgain') : t('entryLogin')}
    </Link>
  );

  return (
    <div className={['cv-container py-8 sm:py-12', className].filter(Boolean).join(' ')}>
      <Card as="section" padding="lg" className="mx-auto grid max-w-xl gap-6" aria-labelledby="guest-entry-title">
        {ended ? <SessionEndNotice note={ended} /> : null}
        <ParkedGuestResume onResumed={onStarted} />
        <div className="grid gap-2">
          <h1 id="guest-entry-title" className="m-0 font-display text-h2 text-ink">
            {returning ? t('entryTitleReturning') : t('entryTitle')}
          </h1>
          <p className="m-0 text-body text-ink-2">{returning ? t('entryTextReturning') : t('entryText')}</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {returning ? loginButton : tryButton}
          {returning ? tryButton : loginButton}
        </div>
        {error ? (
          <p role="alert" className="m-0 text-ui font-medium text-danger">
            {error}
          </p>
        ) : null}
        <p className="m-0 text-ui text-ink-2">
          <Link href={registerLink} className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-2">
            {t('entryRegister')}
          </Link>
        </p>
      </Card>
    </div>
  );
}

export default GuestEntry;
