'use client';

import { useCallback, useState, useEffect, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { api, type SubscriptionStatusView } from '@/lib/api';
import { isGuestUser } from '@/lib/guest';
import { useIsNative } from '@/lib/platform';
import { loginHref } from '@/lib/return-path';
import { OFFER_FEATURES, type OfferCell } from '@/lib/offer';
import { publishedStoreLinks } from '@/lib/store-links';
import { GuestFeatureNote } from '@/components/guest/GuestFeatureNote';
import { NativePaywall } from '@/components/purchases/NativePaywall';
import { Alert, Badge, Button, Card, ExternalLink, PremiumBadge, Skeleton, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import { SettingsHeader } from '../_components/SettingsHeader';

function Check({ label }: { label: string }) {
  return (
    <>
      <svg viewBox="0 0 16 16" className="mx-auto size-4 text-ok" fill="none" aria-hidden="true">
        <path d="M3.2 8.4 6.4 11.4 12.8 4.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="sr-only">{label}</span>
    </>
  );
}

function Dash({ label }: { label: string }) {
  return (
    <>
      <span aria-hidden="true" className="text-ink-2">
        —
      </span>
      <span className="sr-only">{label}</span>
    </>
  );
}

interface PlanCardProps {
  name: ReactNode;
  audience: string;
  price: ReactNode;
  priceNote: ReactNode;
  points: string[];
  current: boolean;
  currentLabel: string;
  featured?: boolean;
  footer?: ReactNode;
  id: string;
}

/** Une formule : nom, pour qui, prix, trois points, et l'état ou l'action. */
function PlanCard({ name, audience, price, priceNote, points, current, currentLabel, featured, footer, id }: PlanCardProps) {
  return (
    <Card
      as="article"
      aria-labelledby={id}
      padding="lg"
      tone={featured ? 'surface' : 'outline'}
      className={cx('relative flex flex-col gap-6', featured && 'shadow-[inset_0_3px_0_var(--ink)]')}
    >
      <header className="grid gap-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id={id} className="m-0 font-display text-h3 text-ink">
            {name}
          </h3>
          {current ? (
            <Badge tone="accent" dot>
              {currentLabel}
            </Badge>
          ) : null}
        </div>
        <p className="m-0 text-ui text-ink-2">{audience}</p>
      </header>

      <div className="grid gap-1 border-y border-line py-5">
        <p className="m-0 flex items-baseline gap-1.5 text-ink">{price}</p>
        <p className="m-0 text-ui text-ink-2">{priceNote}</p>
      </div>

      <ul className="m-0 grid list-none gap-3 p-0">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-3 text-body text-ink">
            <svg viewBox="0 0 16 16" className="mt-1 size-4 shrink-0 text-ok" fill="none" aria-hidden="true">
              <path d="M3.2 8.4 6.4 11.4 12.8 4.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{point}</span>
          </li>
        ))}
      </ul>

      {footer ? <div className="mt-auto grid gap-3 pt-2">{footer}</div> : null}
    </Card>
  );
}

/** Fin d'abonnement : ce qui reste, ou ce qui s'arrête. */
function AfterList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="grid content-start gap-2">
      <h3 className="m-0 text-ui font-medium text-ink">{title}</h3>
      <ul className="m-0 grid gap-1.5 pl-4 text-ui text-ink-2">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Fiches de l'app sur les stores où elle est publiée (web). */
function StoreLinks({ label }: { label: string }) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-wrap gap-x-4 p-0 text-ui">
      {publishedStoreLinks().map((link) => (
        <li key={link.key}>
          <ExternalLink
            href={link.href}
            className="inline-flex min-h-11 items-center font-medium text-accent-text underline decoration-1 underline-offset-[0.18em] hover:text-ink"
          >
            {link.name}
          </ExternalLink>
        </li>
      ))}
    </ul>
  );
}

/**
 * W6-08 — L'abonnement Premium se souscrit uniquement dans l'application mobile
 * (achats intégrés App Store / Google Play, RevenueCat). Dans l'app native : paywall du store
 * (`NativePaywall`). Le web affiche l'état et le lien de gestion, jamais de bouton d'achat. Offre (docs/PRODUCT.md) : gratuit = 1 animal et son carnet complet ;
 * Premium = plusieurs animaux, accès vétérinaire, suivi médical avancé, page publique, habitat et reproduction. Aucun prix affiché sur le web :
 * le tarif vient des stores (RevenueCat) et s'affiche dans l'app avant tout achat. Tant qu'aucune
 * fiche de store n'est en ligne, la page dit que Premium arrivera avec l'app, sans date.
 */
export default function AbonnementPage() {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const { user, token, isLoading: authLoading } = useAuth();
  const native = useIsNative();
  const [status, setStatus] = useState<SubscriptionStatusView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.push(loginHref());
  }, [user, authLoading, router]);

  const loadStatus = useCallback(() => {
    if (!token) return;
    api
      .getSubscription(token)
      .then((next) => {
        setStatus(next);
        setLoadFailed(false);
      })
      // Une panne n'est pas une fin d'abonnement : on s'en tient au profil, et on le dit.
      .catch(() => setLoadFailed(true));
  }, [token]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  if (authLoading || !user || (token && status === null && !loadFailed)) {
    return (
      <div className="cv-container py-6 sm:py-8">
        <SkeletonGroup label={t('common.loading')} className="grid gap-6">
          <Skeleton width="45%" height={40} />
          <div className="grid gap-6 md:grid-cols-2">
            <Skeleton shape="block" height={420} />
            <Skeleton shape="block" height={420} />
          </div>
        </SkeletonGroup>
      </div>
    );
  }

  const guest = isGuestUser(user);
  const premium = Boolean(status?.premium ?? status?.isPremium ?? user.isPremium);
  const periodEnd = status?.currentPeriodEnd
    ? new Date(status.currentPeriodEnd).toLocaleDateString(locale, { dateStyle: 'long' })
    : null;
  /** Abonnement terminé, y compris une échéance passée dont le store n'a pas encore averti. */
  const ended = !premium && !!status?.source && !!status.status && status.status !== 'BILLING_ISSUE' && status.status !== 'IN_GRACE_PERIOD';
  const currentLabel = t('plans.yourPlan');
  const stores = publishedStoreLinks();
  const onSale = native || stores.length > 0;

  const offerCell = (value: OfferCell) => {
    if (value === 'one') return <span className="font-mono text-ink">1</span>;
    if (value === 'unlimited') return <span className="font-mono text-ink">{t('plans.unlimited')}</span>;
    return value ? <Check label={t('plans.included')} /> : <Dash label={t('plans.notIncluded')} />;
  };
  // Premium accordé par l'équipe : pas de rythme de paiement à annoncer.
  const billing = status?.plan && (status.source === 'APPLE' || status.source === 'GOOGLE') ? status.plan : null;

  const freeFooter = !premium && !guest ? <p className="m-0 text-ui text-ink-2">{t('plans.freeFooter')}</p> : null;

  let premiumFooter: ReactNode;
  if (premium) {
    premiumFooter = status?.manageUrl ? (
      <ExternalLink
        href={status.manageUrl}
        className={buttonClasses({ variant: 'secondary', fullWidth: true })}
      >
        {t('subscription.manage')}
        <span className="sr-only"> {t('plans.newTab')}</span>
      </ExternalLink>
    ) : null;
  } else if (guest && onSale) {
    // Invité : l'achat exige d'abord un compte (l'API répond 403 GUEST_ACCOUNT).
    premiumFooter = <GuestFeatureNote>{t('guest.subscriptionNote')}</GuestFeatureNote>;
  } else if (native) {
    // App native : achat intégré (prix et durée lus dans le store), restauration, gestion.
    premiumFooter = <NativePaywall manageUrl={status?.manageUrl ?? null} onActivated={loadStatus} />;
  } else {
    premiumFooter = (
      <div className="grid gap-1 rounded-control bg-sunken px-4 py-3" role="note">
        <p className="m-0 font-medium text-ink">{t(onSale ? 'plans.whereTitle' : 'plans.whereTitleLater')}</p>
        <p className="m-0 text-ui text-ink-2">
          {onSale
            ? t('plans.whereText', { platforms: new Intl.ListFormat(locale, { type: 'conjunction' }).format(stores.map((store) => store.platform)) })
            : t('plans.whereTextLater')}
        </p>
        {onSale ? <StoreLinks label={t('plans.storeLinksLabel')} /> : null}
      </div>
    );
  }

  return (
    <div className="cv-container grid gap-10 py-6 sm:py-8">
      <SettingsHeader
        title={t('plans.title')}
        description={t('plans.lead')}
        marginNote={premium ? t('guest.premium') : t('settings.planFreeShort')}
        marginLabel={t('plans.currentPlanLabel')}
      />

      {loadFailed ? (
        <Alert
          severity="warning"
          title={t('plans.statusUnavailable')}
          action={
            <Button variant="secondary" size="sm" onClick={loadStatus}>
              {t('plans.retry')}
            </Button>
          }
        />
      ) : null}

      {/* Abonnement store connu : état, échéance, gestion. */}
      {status?.source ? (
        <Card as="section" title={t('subscription.statusTitle')} titleId="subscription-status-title">
          <dl className="m-0 grid gap-4 text-ui sm:grid-cols-3">
            <div className="grid gap-1">
              <dt className="text-ink-2">{t('plans.statusPlan')}</dt>
              <dd className="m-0 flex items-center gap-2 text-ink">
                {premium ? <PremiumBadge label={t('guest.premium')} /> : t('settings.planFreeShort')}
                {billing ? <span>{t(billing === 'yearly' ? 'subscription.yearly' : 'subscription.monthly')}</span> : null}
              </dd>
            </div>
            <div className="grid gap-1">
              <dt className="text-ink-2">{t('subscription.sourceLabel')}</dt>
              <dd className="m-0 text-ink">{t(`subscription.source${status.source}`)}</dd>
            </div>
            {premium && periodEnd ? (
              <div className="grid gap-1">
                <dt className="text-ink-2">{status.willRenew ? t('plans.renewsLabel') : t('plans.endsLabel')}</dt>
                <dd className="m-0 font-mono text-ink">{periodEnd}</dd>
              </div>
            ) : null}
          </dl>
          {status.status === 'BILLING_ISSUE' || status.status === 'IN_GRACE_PERIOD' ? (
            <Alert
              severity="warning"
              className="mt-5"
              title={t('subscription.billingIssue')}
              action={
                status.manageUrl ? (
                  <ExternalLink href={status.manageUrl} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
                    {t('subscription.manage')}
                    <span className="sr-only"> {t('plans.newTab')}</span>
                  </ExternalLink>
                ) : undefined
              }
            >
              {premium && periodEnd ? <p className="m-0">{t('subscription.graceUntil', { date: periodEnd })}</p> : null}
            </Alert>
          ) : null}
          {ended ? (
            <div className="mt-6 grid gap-5 border-t border-line pt-5">
              <p className="m-0 font-medium text-ink">{periodEnd ? t('subscription.expiredOn', { date: periodEnd }) : t('subscription.expired')}</p>
              <div className="grid gap-5 sm:grid-cols-2">
                <AfterList title={t('subscription.after.keptTitle')} items={[t('subscription.after.kept1'), t('subscription.after.kept2')]} />
                <AfterList title={t('subscription.after.stopTitle')} items={[t('subscription.after.stop1'), t('subscription.after.stop2'), t('subscription.after.stop3'), t('subscription.after.stop4')]} />
              </div>
              <p className="m-0 text-ui text-ink-2">{t('subscription.after.back')}</p>
            </div>
          ) : null}
        </Card>
      ) : null}

      <section aria-labelledby="plans-heading" className="grid gap-4">
        <h2 id="plans-heading" className="m-0 font-display text-h2 text-ink">
          {t('plans.choiceTitle')}
        </h2>
        <div className="grid gap-6 md:grid-cols-2">
          <PlanCard
            id="plan-free"
            name={t('plans.freeName')}
            audience={t('plans.freeAudience')}
            price={<span className="font-mono text-h3 font-medium">{t('plans.freePrice')}</span>}
            priceNote={t('plans.freePriceNote')}
            points={[t('plans.freePoint1'), t('plans.freePoint2'), t('plans.freePoint3')]}
            current={!premium}
            currentLabel={currentLabel}
            footer={freeFooter}
          />
          <PlanCard
            id="plan-premium"
            featured
            name={
              <span className="inline-flex items-center gap-3">
                {t('guest.premium')}
                <PremiumBadge label={t('plans.premiumTag')} />
              </span>
            }
            audience={t('plans.premiumAudience')}
            // Aucun prix codé en dur : le tarif réel vient des stores (RevenueCat) et s'affiche dans l'app.
            price={<span className="font-display text-h3 font-semibold">{t(onSale ? 'plans.premiumPrice' : 'plans.premiumPriceLater')}</span>}
            priceNote={t(onSale ? 'plans.premiumPriceNote' : 'plans.premiumPriceNoteLater')}
            points={[t('plans.premiumPoint1'), t('plans.premiumPoint2'), t('plans.premiumPoint3')]}
            current={premium}
            currentLabel={currentLabel}
            footer={premiumFooter}
          />
        </div>
      </section>

      <section aria-labelledby="compare-heading" className="grid max-w-3xl gap-4">
        <h2 id="compare-heading" className="m-0 font-display text-h3 text-ink">
          {t('plans.compareTitle')}
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[18rem] border-collapse text-left text-ui">
            <thead>
              <tr className="border-b-2 border-ink">
                <th scope="col" className="py-3 pr-4 font-medium text-ink-2">
                  {t('plans.featureColumn')}
                </th>
                <th scope="col" className="w-20 py-3 text-center font-medium text-ink sm:w-32">
                  {t('plans.freeName')}
                </th>
                <th scope="col" className="w-20 py-3 text-center font-medium text-ink sm:w-32">
                  {t('guest.premium')}
                </th>
              </tr>
            </thead>
            <tbody>
              {OFFER_FEATURES.map((feature) => (
                <tr key={feature.key} className="border-b border-line">
                  <th scope="row" className="py-3 pr-4 font-normal text-ink">
                    {t(`plans.features.${feature.key}`)}
                  </th>
                  <td className="py-3 text-center">{offerCell(feature.free)}</td>
                  <td className="py-3 text-center">{offerCell(feature.premium)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="faq-heading" className="grid gap-x-6 gap-y-4 md:grid-cols-12">
        <h2 id="faq-heading" className="m-0 font-display text-h3 text-ink md:col-span-4">
          {t('plans.faqTitle')}
        </h2>
        <dl className="m-0 grid md:col-span-8">
          {[1, 2, 3].map((n) => (
            <div key={n} className="grid gap-1 border-t border-line py-4">
              <dt className="font-medium text-ink">{t(`plans.faq${n}Q`)}</dt>
              <dd className="m-0 text-ui text-ink-2">{t(n !== 2 && !onSale ? `plans.faq${n}ALater` : `plans.faq${n}A`)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
