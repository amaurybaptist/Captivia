'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { setFlash } from '@/lib/flash';
import { focusField } from '@/lib/focus-error';
import { GUEST_UPGRADE_PATH, isGuestUser, type AuthPayload } from '@/lib/guest';
import { handOverGuest } from '@/lib/guest-handover';
import { takeLoginEmail } from '@/lib/login-email';
import { parkGuest } from '@/lib/parked-guests';
import { useNextPath, withNext } from '@/lib/return-path';
import { SessionEndNotice, useSessionEnd } from '@/components/account/SessionEndNotice';
import { ParkedGuestResume } from '@/components/guest/ParkedGuestResume';
import { useGuestAnimalName } from '@/components/guest/useGuestAnimalName';
import { useStartGuest } from '@/components/guest/useStartGuest';
import { AuthFrame, OrDivider } from '@/components/auth/AuthFrame';
import { PasswordField } from '@/components/auth/PasswordField';
import { Alert, Button, ExternalLink, Field, buttonClasses } from '@/components/ui';

/** Compte reconnu, mais sa formule n'a plus de place pour l'animal suivi sans compte. */
interface PendingChoice {
  session: AuthPayload;
  guestRefreshToken: string;
}

export default function LoginPage() {
  const t = useTranslations();
  const router = useRouter();
  const { login, user, isLoading } = useAuth();
  const next = useNextPath();
  const home = next ?? '/mes-animaux';
  const tGuest = useTranslations('guest');
  const { start: startGuest, starting: guestStarting, error: guestError } = useStartGuest();
  const animalName = useGuestAnimalName();
  const sessionEnd = useSessionEnd();
  const guest = isGuestUser(user);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [choice, setChoice] = useState<PendingChoice | null>(null);
  const [mobileLink, setMobileLink] = useState<string | null>(null);
  const emailTaken = useRef(false);

  useEffect(() => {
    // Adresse reprise de l'inscription (« Se connecter à ce compte ») : une seule lecture.
    if (emailTaken.current) return;
    emailTaken.current = true;
    const known = takeLoginEmail();
    if (known) setEmail(known);
  }, []);

  useEffect(() => {
    // Déjà connecté (lien ancien, retour en arrière) : rien à faire ici.
    if (!isLoading && user && !guest) router.replace(home);
  }, [isLoading, user, guest, router, home]);

  useEffect(() => {
    // Lien « test sur téléphone » : outil de développement uniquement.
    if (process.env.NODE_ENV !== 'development' || typeof window === 'undefined') return;
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!isLocal) return;
    fetch('/api/mobile-link')
      .then((r) => r.json())
      .then((d) => setMobileLink(d.urlFr || d.url))
      .catch(() => {});
  }, []);

  const open = (session: AuthPayload) => {
    login(session.accessToken, session.user, session.refreshToken, { guestSettled: true });
    router.push(home);
  };

  const park = (guestRefreshToken: string) => {
    parkGuest(guestRefreshToken, animalName ?? null, user?.guestRetentionDays);
    setFlash({
      key: animalName ? 'guest.parkedNoticeNamed' : 'guest.parkedNotice',
      values: animalName ? { name: animalName } : undefined,
      tone: 'info',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const session = await api.login(email.trim(), password);
      const handover = guest ? await handOverGuest(session.accessToken) : null;
      if (handover?.kind === 'full') {
        setChoice({ session, guestRefreshToken: handover.guestRefreshToken });
        return;
      }
      if (handover?.kind === 'claimed') {
        setFlash({ key: 'guest.claimed', values: { name: handover.animals.map((a) => a.name).join(', ') } });
      }
      if (handover?.kind === 'postponed') park(handover.guestRefreshToken);
      open(session);
    } catch (err: unknown) {
      // Identifiants refusés : message traduit, jamais le texte brut de l'API.
      setError(t(errorKey(err, { statuses: { 400: 'auth.invalidCredentials', 401: 'auth.invalidCredentials' } })));
      focusField('password');
    } finally {
      setLoading(false);
    }
  };

  if (choice) {
    const accountEmail = choice.session.user.email ?? email;
    return (
      <AuthFrame
        title={animalName ? tGuest('fullTitleNamed', { name: animalName }) : tGuest('fullTitle')}
        lead={tGuest('fullLead', { email: accountEmail })}
        photo="leopardGecko"
      >
        <div className="grid gap-4">
          <Button
            size="lg"
            fullWidth
            wrap
            onClick={() => {
              park(choice.guestRefreshToken);
              open(choice.session);
            }}
          >
            {tGuest('fullPark')}
          </Button>
          <p className="m-0 text-ui text-ink-2">{tGuest('fullParkText')}</p>
          <OrDivider label={t('common.or')} />
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            wrap
            onClick={() => {
              // La session du compte vient d'être ouverte côté serveur : elle est refermée.
              if (choice.session.refreshToken) void api.logout(choice.session.refreshToken).catch(() => undefined);
              setChoice(null);
              setPassword('');
              router.push('/mes-animaux');
            }}
          >
            {tGuest('fullStay')}
          </Button>
          <p className="m-0 text-ui text-ink-2">{tGuest('fullStayText')}</p>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t('auth.loginHeading')} lead={sessionEnd ? undefined : t('auth.loginLead')}>
      <div className="grid gap-8">
        {!user && sessionEnd ? <SessionEndNotice note={sessionEnd} /> : null}

        {/* Sans compte : l'animal est rattaché au compte à la connexion, s'il reste une place. */}
        {guest && (
          <Alert
            severity="info"
            title={animalName ? tGuest('loginGuestTitleNamed', { name: animalName }) : tGuest('loginGuestTitle')}
            action={
              <Link href={withNext(GUEST_UPGRADE_PATH, next)} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
                {tGuest('loginGuestUpgrade')}
              </Link>
            }
          >
            {tGuest('loginGuestText')}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="grid gap-5">
          <Field label={t('auth.emailLabel')} id="email">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>

          <div className="grid gap-2">
            <PasswordField
              id="password"
              label={t('auth.passwordLabel')}
              value={password}
              onChange={setPassword}
              required
              autoComplete="current-password"
            />
            <Link href="/forgot-password" className="-mb-2 inline-flex min-h-11 items-center justify-self-end text-ui text-accent-text underline underline-offset-2">
              {t('auth.forgotPassword')}
            </Link>
          </div>

          {error && <Alert severity="urgent" title={error} />}

          <Button type="submit" size="lg" fullWidth loading={loading}>
            {t('auth.loginButton')}
          </Button>
        </form>

        {/* Sans session : l'app s'utilise aussi sans compte (1 animal, carnet complet). */}
        {!user && (
          <section aria-labelledby="login-guest-title" className="grid gap-4">
            <OrDivider label={t('common.or')} />
            <ParkedGuestResume onResumed={() => router.push(home)} />
            <div className="grid gap-1">
              <h2 id="login-guest-title" className="m-0 font-display text-h4 font-semibold text-ink">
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
          {t('auth.noAccount')}{' '}
          <Link href={withNext('/register', next)} className="font-medium text-accent-text underline underline-offset-2">
            {t('auth.createAccountLink')}
          </Link>
        </p>

        {process.env.NODE_ENV === 'development' && mobileLink && (
          <div className="grid gap-1 rounded-card border border-dashed border-line-strong p-4 text-ui text-ink-2">
            <strong className="text-ink">Lien pour tester sur votre téléphone (même Wi‑Fi)</strong>
            <ExternalLink href={mobileLink} className="font-mono text-meta break-all text-accent-text">
              {mobileLink}
            </ExternalLink>
            <p className="m-0">Gardez le backend lancé sur ce PC (port 3001).</p>
          </div>
        )}
      </div>
    </AuthFrame>
  );
}
