'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError, api, type PublicAnimalProfile } from '@/lib/api';
import { Link } from '@/i18n/navigation';
import { PublicAnimalView } from '@/components/animal-share/PublicAnimalView';
import { SightingForm } from '@/components/animal-share/SightingForm';
import { AnimalSilhouette, Button, EmptyState, SectionHeader, Skeleton, SkeletonGroup, SkeletonText, buttonClasses } from '@/components/ui';

/** Attentes avant de réessayer seul, réseau coupé ou trop lent. */
const RETRY_DELAYS_MS = [1500, 4000];

/** Toujours le même objet : React ne touche pas à ce que `quick-contact.js` a posé, d'un rendu à l'autre. */
const LEFT_ALONE = { __html: '' };

type State = { status: 'loading' | 'unavailable' | 'error' } | { status: 'ready'; profile: PublicAnimalProfile };

/** Lien inconnu, ancien ou désactivé : la même page dans tous les cas, utile à qui tient un animal. */
function Unavailable() {
  const t = useTranslations('animalPublic');
  return (
    <div className="grid gap-8">
      <SectionHeader title={t('unavailableTitle')} description={t('unavailableBody')} />
      <div className="grid gap-8 md:grid-cols-2 md:gap-10">
        <section aria-labelledby="found-title">
          <h2 id="found-title" className="m-0 mb-3 font-display text-h3 font-semibold text-ink">
            {t('adviceTitle')}
          </h2>
          <ol className="m-0 list-decimal space-y-3 pl-6 text-body text-ink marker:font-mono marker:text-ink-2">
            <li>{t('adviceKeep')}</li>
            <li>{t('adviceScan')}</li>
            <li>{t('adviceTell')}</li>
          </ol>
        </section>
        <section aria-labelledby="owner-title" className="grid content-start justify-items-start gap-3">
          <h2 id="owner-title" className="m-0 font-display text-h3 font-semibold text-ink">
            {t('ownerTitle')}
          </h2>
          <p className="m-0 text-body text-ink">{t('ownerBody')}</p>
          <Link href="/mes-animaux" className={buttonClasses({ variant: 'secondary' })}>
            {t('ownerAction')}
          </Link>
        </section>
      </div>
    </div>
  );
}

/**
 * Page publique d'un animal (lien ou QR code partagé par son propriétaire). Liste blanche renvoyée par
 * l'API ; pendant un avis de recherche, de quoi reconnaître l'animal et prévenir.
 */
export default function AnimalPublicPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const t = useTranslations();
  const [slug, setSlug] = useState<string | null>(null);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  // `params` reste une promesse : dans l'app, elle vient de la query et `use()` suspendrait la page.
  useEffect(() => {
    params.then((p) => setSlug(p.slug));
  }, [params]);

  useEffect(() => {
    if (slug === null) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (tries: number) => {
      api
        .getPublicAnimal(slug, { photo: false })
        .then((profile) => {
          if (!cancelled) setState({ status: 'ready', profile });
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          if (err instanceof ApiError && (err.status === 404 || err.status === 400)) return setState({ status: 'unavailable' });
          // Mauvais réseau : on insiste avant de demander un geste à une personne qui tient un animal.
          if (tries < RETRY_DELAYS_MS.length) timer = setTimeout(() => load(tries + 1), RETRY_DELAYS_MS[tries]);
          else setState({ status: 'error' });
        });
    };
    load(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [slug, attempt]);

  // La photo pèse plus que tout le reste : elle vient après, le bouton d'appel est déjà là.
  const photoLater = state.status === 'ready' && state.profile.photoLater === true;
  useEffect(() => {
    if (slug === null || !photoLater) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (tries: number) => {
      api
        .getPublicAnimal(slug)
        .then((profile) => {
          if (!cancelled) setState({ status: 'ready', profile });
        })
        .catch(() => {
          if (cancelled) return;
          if (tries < RETRY_DELAYS_MS.length) timer = setTimeout(() => load(tries + 1), RETRY_DELAYS_MS[tries]);
          else setState((current) => (current.status === 'ready' ? { status: 'ready', profile: { ...current.profile, photoLater: false } } : current));
        });
    };
    load(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [slug, photoLater]);

  // Le réseau revient : la page se recharge seule.
  useEffect(() => {
    if (state.status !== 'error') return;
    const retry = () => {
      setState({ status: 'loading' });
      setAttempt((n) => n + 1);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [state.status]);

  const lost = state.status === 'ready' ? state.profile.lost : undefined;

  return (
    // Hauteur d'écran réservée dès le chargement : le pied de page ne saute pas quand la page arrive.
    <div className="cv-container min-h-svh py-6 sm:py-10">
      <div className="mx-auto grid max-w-4xl gap-10">
        {state.status === 'loading' || state.status === 'error' ? (
          // Rempli par `public/quick-contact.js` avant que cette page soit active ; gardé si elle échoue.
          <div
            id="quick-contact"
            suppressHydrationWarning
            className="empty:hidden"
            data-call={t('animalPublic.call', { number: '{number}' })}
            data-write={t('animalPublic.write')}
            data-look={buttonClasses({ wrap: true, fullWidth: true, className: 'py-2' })}
            dangerouslySetInnerHTML={LEFT_ALONE}
          />
        ) : null}

        {state.status === 'loading' ? (
          <SkeletonGroup label={t('common.loading')} className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-10">
            <Skeleton shape="block" className="aspect-square w-full" />
            <div className="grid content-start gap-6">
              <Skeleton width="60%" height={40} />
              <SkeletonText lines={4} />
            </div>
          </SkeletonGroup>
        ) : null}

        {state.status === 'unavailable' ? <Unavailable /> : null}

        {state.status === 'error' ? (
          <EmptyState
            size="page"
            headingLevel={1}
            title={t('animalPublic.errorTitle')}
            benefit={t('animalPublic.errorBody')}
            illustration={<AnimalSilhouette kind="other" size={72} />}
            action={
              <Button
                onClick={() => {
                  setState({ status: 'loading' });
                  setAttempt((n) => n + 1);
                }}
              >
                {t('common.retry')}
              </Button>
            }
          />
        ) : null}

        {state.status === 'ready' ? (
          <PublicAnimalView profile={state.profile}>
            {slug && lost?.relay ? <SightingForm slug={slug} defaultOpen={!lost.contact} /> : null}
          </PublicAnimalView>
        ) : null}

        {state.status === 'ready' ? (
          <p className="m-0 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-meta text-ink-2">
            <span>{t('animalPublic.sharedWith')}</span>
            <Link href="/mes-animaux" className="inline-flex min-h-11 items-center font-medium text-accent-text underline decoration-1 underline-offset-[0.18em] hover:text-ink">
              {t('guest.entryTry')}
            </Link>
          </p>
        ) : null}
      </div>
    </div>
  );
}
