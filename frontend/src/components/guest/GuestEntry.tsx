'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Button, PlaceScene, buttonClasses } from '@/components/ui';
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
 *
 * C'est souvent le premier écran de l'app : un rebord de fenêtre qui attend son chat, pas une carte vide.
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
      <section
        data-place="cat"
        aria-labelledby="guest-entry-title"
        className="cv-bleed -mt-8 overflow-hidden rounded-card bg-tint sm:mx-auto sm:mt-0 sm:max-w-3xl lg:grid lg:max-w-none lg:grid-cols-2"
      >
        <PlaceScene place="cat" sizes="(min-width: 1024px) 45vw, 100vw" className="aspect-[2/1] sm:aspect-[5/2] lg:order-2 lg:aspect-auto lg:min-h-96 lg:[&_.cv-scene__day]:[--scene-x:20%] lg:[&_.cv-scene__night]:[--scene-x:90%]" />
        <div className="grid gap-6 px-4 pt-6 pb-8 sm:p-8 lg:content-center lg:px-10 lg:py-12">
          {ended ? <SessionEndNotice note={ended} /> : null}
          <ParkedGuestResume onResumed={onStarted} />
          <div className="grid gap-2">
            <h1 id="guest-entry-title" className="m-0 font-display text-h1 text-ink">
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
        </div>
      </section>
    </div>
  );
}

export default GuestEntry;
