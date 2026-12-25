'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Camera, Lock, MessageCircle } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, api } from '@/lib/api';
import {
  communityApi,
  communityErrorKey,
  formatLongDate,
  markCommunityAvailable,
  markCommunityUnavailable,
  type CommunityErrorKey,
  type CommunityMe,
} from '@/lib/community';
import { GUEST_UPGRADE_PATH } from '@/lib/guest';
import { communityDecisionPath } from '@/lib/platform';
import { useAuthHref } from '@/lib/return-path';
import { CommonsPhoto } from '@/components/CommonsPhoto';
import { Alert, Button, SectionHeader, Skeleton, SkeletonGroup, buttonClasses } from '@/components/ui';
import { knownMe, rememberMe } from './communityMemory';
import { useCommunityAvailability } from './primitives';

export interface CommunitySession {
  token: string;
  userId: string;
  /** Session invité (« Essayer sans compte ») : lecture seule. */
  isGuest: boolean;
  /** Profil et éligibilité (`GET /community/profile`). */
  me: CommunityMe;
  reloadMe: () => Promise<void>;
}

/** Exporté pour les tests des composants qui lisent la session (`useCommunity`). */
export const CommunityContext = createContext<CommunitySession | null>(null);

/** Session communauté de la page (à appeler sous `CommunityGate`). */
export function useCommunity(): CommunitySession {
  const value = useContext(CommunityContext);
  if (!value) throw new Error('useCommunity() hors de <CommunityGate>');
  return value;
}

/** Variante tolérante (composants partagés hors des pages de la communauté). */
export function useOptionalCommunity(): CommunitySession | null {
  return useContext(CommunityContext);
}

export function GateSkeleton() {
  const t = useTranslations('community');
  return (
    <SkeletonGroup label={t('loading')} className="grid gap-4">
      <Skeleton width="40%" height={36} />
      <Skeleton width="70%" />
      <Skeleton shape="block" height={220} />
      <Skeleton shape="block" height={160} />
    </SkeletonGroup>
  );
}

/** Annonce et invitation : ce qu'on trouve dans la communauté, une photo, les actions (`actFirst` : dès l'arrivée). */
function Introduction({ title, lead, actions, actFirst = false }: { title: string; lead: string; actions: ReactNode; actFirst?: boolean }) {
  const t = useTranslations('community');
  const points = [
    { key: 'show', Icon: Camera },
    { key: 'ask', Icon: MessageCircle },
    { key: 'private', Icon: Lock },
  ] as const;
  return (
    <div className="grid gap-8">
      <header data-place="aviary" className="cv-bleed grid overflow-hidden rounded-card bg-tint lg:grid-cols-2">
        <div className="grid content-center gap-5 px-4 pt-3 pb-6 sm:px-6 lg:px-8 lg:py-10">
          <SectionHeader title={title} description={lead} />
          {actFirst ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
        </div>
        <CommonsPhoto photo="cockatiels" ratio="3/2" sizes="(min-width: 1024px) 45vw, 100vw" className="order-first lg:order-none [&_.cv-photo]:rounded-none [&_figcaption]:px-4 [&_figcaption]:pb-2 sm:[&_figcaption]:px-6" />
      </header>
      <div className="grid max-w-3xl content-start gap-6">
        <ul className="m-0 grid list-none gap-0 divide-y divide-line p-0">
          {points.map(({ key, Icon }) => (
            <li key={key} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3 py-4 first:pt-0">
              <Icon size={22} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 text-accent-text" />
              <div className="grid gap-0.5">
                <h2 className="m-0 font-display text-h4 font-semibold text-ink">{t(`intro.${key}.title`)}</h2>
                <p className="m-0 max-w-prose text-body text-ink-2">{t(`intro.${key}.body`)}</p>
              </div>
            </li>
          ))}
        </ul>
        {actFirst ? null : <div className="flex flex-wrap items-center gap-3">{actions}</div>}
        <p className="m-0 max-w-prose text-ui text-ink-2">
          {t('intro.rulesNote')}{' '}
          <Link href="/communaute/regles" className="text-accent-text underline underline-offset-2">
            {t('aside.rulesLink')}
          </Link>
        </p>
      </div>
    </div>
  );
}

/** Volet fermé (serveur `COMMUNITY_ENABLED=false` ou drapeau de build) : annonce, sans lien mort. */
export function CommunitySoon() {
  const t = useTranslations('community');
  return (
    <Introduction
      title={t('soon.title')}
      lead={t('soon.body')}
      actions={
        <Link href="/mes-animaux" className={buttonClasses()}>
          {t('soon.action')}
        </Link>
      }
    />
  );
}

/** Pages que l'on ouvre par un lien reçu (partage, e-mail) : on dit pourquoi elles demandent un compte. */
const LINKED_PAGES = /^\/communaute\/(publication|u|theme|messages|decisions)(\/|$)/;

/** Visiteur sans session : la communauté demande un compte ; la page demandée s'ouvre après la connexion. */
function JoinInvite() {
  const t = useTranslations('community');
  const linked = LINKED_PAGES.test(usePathname());
  const register = (
    <Link key="register" href={useAuthHref('/register')} className={buttonClasses({ variant: linked ? 'secondary' : 'primary' })}>
      {t('join.register')}
    </Link>
  );
  const login = (
    <Link key="login" href={useAuthHref('/login')} className={buttonClasses({ variant: linked ? 'primary' : 'secondary' })}>
      {t('join.login')}
    </Link>
  );
  return (
    <Introduction
      title={t(linked ? 'join.linkedTitle' : 'join.title')}
      lead={t(linked ? 'join.linkedBody' : 'join.body')}
      // Venu pour une page précise, souvent depuis un e-mail à un membre : la connexion d'abord.
      actFirst={linked}
      actions={
        <>
          {linked ? login : register}
          {linked ? register : login}
        </>
      }
    />
  );
}

/** Action d'un message qui passe par une page de session, avec retour à la page affichée. */
function SessionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={useAuthHref(href)} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
      {children}
    </Link>
  );
}

/**
 * Message d'un état ou d'un refus (code de l'API → texte au ton de PRODUCT.md), avec l'action qui
 * débloque la situation : créer un compte, vérifier l'e-mail, activer son profil, relire les
 * règles, consulter la décision de suspension…
 */
export function CommunityNotice({
  errorKey,
  severity = 'warning',
  onRetry,
  suspendedUntil,
  accountWide = false,
  decisionId,
  className,
  token,
}: {
  errorKey: CommunityErrorKey;
  severity?: 'info' | 'warning' | 'urgent';
  onRetry?: () => void;
  /** Suspension : date de fin (déjà mise en forme). */
  suspendedUntil?: string | null;
  /** Suspension portée par le compte alors qu'aucun profil n'existe (départ puis retour). */
  accountWide?: boolean;
  decisionId?: string | null;
  className?: string;
  /** Jeton : permet de renvoyer l'e-mail de vérification depuis le message. */
  token?: string | null;
}) {
  const t = useTranslations('community');
  const locale = useLocale();
  // Fin de suspension : celle annoncée par `GET /community/profile` (portée par le compte, même
  // sans profil), sauf date déjà mise en forme par l'appelant.
  const community = useOptionalCommunity();
  const accountUntil = community?.me.suspendedUntil ?? community?.me.profile?.suspendedUntil ?? null;
  const until = suspendedUntil ?? (accountUntil ? formatLongDate(accountUntil, locale) : null);
  const [resend, setResend] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const sendVerification = async () => {
    if (!token) return;
    setResend('sending');
    try {
      await api.resendVerification(token);
      setResend('sent');
    } catch {
      setResend('error');
    }
  };

  let action: ReactNode = null;
  switch (errorKey) {
    case 'guest':
      action = <SessionLink href={GUEST_UPGRADE_PATH}>{t('actions.createAccount')}</SessionLink>;
      break;
    case 'emailNotVerified':
      action =
        resend === 'sent' ? (
          <span className="text-ui font-medium text-ok">{t('actions.verificationSent')}</span>
        ) : token ? (
          <Button variant="secondary" size="sm" onClick={sendVerification} loading={resend === 'sending'}>
            {t('actions.resendVerification')}
          </Button>
        ) : null;
      break;
    case 'profileRequired':
    case 'ageRequired':
    case 'rulesNotAccepted':
      action = (
        <Link href="/communaute/profil" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          {errorKey === 'rulesNotAccepted' ? t('actions.reviewRules') : t('actions.createProfile')}
        </Link>
      );
      break;
    case 'suspended':
      action = (
        <Link
          href={decisionId ? communityDecisionPath(decisionId) : '/communaute/decisions'}
          className={buttonClasses({ variant: 'secondary', size: 'sm' })}
        >
          {t('actions.seeDecision')}
        </Link>
      );
      break;
    case 'session':
      action = <SessionLink href="/login">{t('actions.login')}</SessionLink>;
      break;
    case 'network':
    case 'generic':
      action = onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t('actions.retry')}
        </Button>
      ) : null;
      break;
    default:
      action = null;
  }

  return (
    <Alert severity={severity} className={className} title={t(`errors.${errorKey}.title`)} action={action}>
      {errorKey === 'suspended' && until
        ? t('errors.suspended.bodyUntil', { date: until })
        : errorKey === 'suspended' && accountWide
          ? t('errors.suspended.bodyNoDate')
          : t(`errors.${errorKey}.body`)}
      {resend === 'error' ? <span className="mt-1 block text-danger">{t('actions.verificationError')}</span> : null}
    </Alert>
  );
}

/**
 * Garde de toutes les pages de la communauté :
 *  1. volet fermé (drapeau de build, ou 404 de l'API) → annonce « Bientôt » ;
 *  2. pas de session → invitation à créer un compte (la communauté exige un compte), une fois
 *     l'ouverture confirmée : sans réponse de l'API, rien ne promet un volet peut-être fermé ;
 *  3. session → `GET /community/profile` (éligibilité), puis la page avec `useCommunity()`.
 * Un invité (« Essayer sans compte ») lit le fil ; écrire lui est refusé avec une invitation.
 */
export default function CommunityGate({ children }: { children: ReactNode }) {
  const availability = useCommunityAvailability();
  const { user, token, isLoading } = useAuth();
  const userId = user?.id ?? null;
  const [loaded, setLoaded] = useState<{ userId: string; me: CommunityMe } | null>(null);
  const [error, setError] = useState<CommunityErrorKey | null>(null);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    if (!token || !userId) return;
    try {
      const data = await communityApi.me(token);
      markCommunityAvailable();
      rememberMe(userId, data);
      setLoaded({ userId, me: data });
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        markCommunityUnavailable();
        return;
      }
      setError(communityErrorKey(err));
    }
  }, [token, userId]);

  useEffect(() => {
    if (availability === 'unavailable' || !token || !userId) return;
    let cancelled = false;
    communityApi
      .me(token)
      .then((data) => {
        if (cancelled) return;
        markCommunityAvailable();
        rememberMe(userId, data);
        setLoaded({ userId, me: data });
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          markCommunityUnavailable();
          return;
        }
        setError(communityErrorKey(err));
      });
    return () => {
      cancelled = true;
    };
  }, [token, userId, availability, attempt]);

  // Les pages apportent leur propre conteneur ; les états rendus à leur place ont besoin du même.
  const instead = (content: ReactNode) => <CommunityPage>{content}</CommunityPage>;
  if (availability === 'unavailable') return instead(<CommunitySoon />);
  if (isLoading) return instead(<GateSkeleton />);
  if (!token || !user || !userId) return instead(availability === 'available' ? <JoinInvite /> : <CommunitySoon />);
  // Compte déjà lu pendant la visite : la page s'affiche tout de suite, il est relu derrière.
  const me = loaded?.userId === userId ? loaded.me : knownMe(userId);
  if (error && !(me && error === 'network')) {
    return instead(
      <CommunityNotice
        errorKey={error}
        severity="urgent"
        onRetry={() => {
          setError(null);
          setAttempt((n) => n + 1);
        }}
      />,
    );
  }
  if (!me) return instead(<GateSkeleton />);

  return (
    <CommunityContext.Provider value={{ token, userId, isGuest: user.isGuest === true, me, reloadMe: load }}>
      {children}
    </CommunityContext.Provider>
  );
}

/** Mise en page commune : conteneur et rythme vertical des pages de la communauté. */
export function CommunityPage({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return <div className={narrow ? 'cv-container grid max-w-3xl gap-6 py-6 sm:py-8' : 'cv-container grid gap-6 py-6 sm:py-8'}>{children}</div>;
}

/** Bandeau d'éligibilité : le premier motif qui empêche de publier, et comment le lever. */
export function EligibilityNotice({ className, id }: { className?: string; id?: string }) {
  const { me, token } = useCommunity();
  const locale = useLocale();
  if (me.canPublish || me.reasons.length === 0) return null;
  const reason = me.reasons[0];
  const key: CommunityErrorKey =
    reason === 'GUEST_ACCOUNT'
      ? 'guest'
      : reason === 'EMAIL_NOT_VERIFIED'
        ? 'emailNotVerified'
        : reason === 'COMMUNITY_PROFILE_REQUIRED'
          ? 'profileRequired'
          : reason === 'COMMUNITY_RULES_NOT_ACCEPTED'
            ? 'rulesNotAccepted'
            : 'suspended';
  const until = me.suspendedUntil ?? me.profile?.suspendedUntil ?? null;
  return (
    <div id={id} className={className}>
      <CommunityNotice
        errorKey={key}
        severity={key === 'suspended' ? 'warning' : 'info'}
        token={token}
        suspendedUntil={until ? formatLongDate(until, locale) : null}
        accountWide={key === 'suspended' && !me.profile}
      />
    </div>
  );
}
