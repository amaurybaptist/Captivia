'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Button, buttonClasses } from '@/components/ui';
import { hardReload } from '@/lib/hard-navigate';
import { getOfflineStatus, getServerOfflineStatus, isOffline, subscribeOfflineStatus } from '@/lib/offline/status';
import { writeStorage, readStorage } from '@/lib/session';

const RELOADED_KEY = 'captivia.chunkReload';
/** Un seul rechargement automatique par minute : un fichier vraiment absent ne doit pas boucler. */
const RELOAD_GUARD_MS = 60_000;

/** Morceau de l'app introuvable : hors ligne, ou page ouverte avant la publication d'une nouvelle version. */
export function isChunkError(error: Error): boolean {
  return error.name === 'ChunkLoadError' || /(loading|failed to load) (css )?chunk|dynamically imported module/i.test(error.message);
}

export interface ErrorNoticeProps {
  error: Error & { digest?: string };
  reset: () => void;
  homeHref: string;
}

/**
 * Erreur de rendu d'une page. Le message technique n'est jamais affiché : seul le `digest` sert de
 * référence au support. Même cadre que la 404 (page de carnet en pointillés), filet brique à gauche.
 */
export function ErrorNotice({ error, reset, homeHref }: ErrorNoticeProps) {
  const t = useTranslations();
  const { offline } = useSyncExternalStore(subscribeOfflineStatus, getOfflineStatus, getServerOfflineStatus);
  const missingChunk = isChunkError(error);

  useEffect(() => {
    if (missingChunk) return;
    // Chargé à la demande : @sentry/nextjs ne pèse pas sur les pages sans erreur.
    // No-op si Sentry n'est pas initialisé (pas de NEXT_PUBLIC_SENTRY_DSN).
    import('@sentry/nextjs')
      .then((Sentry) => Sentry.captureException(error))
      .catch(() => {});
  }, [error, missingChunk]);

  // Ancienne page après une publication, ou retour du réseau : la recharger suffit.
  useEffect(() => {
    if (!missingChunk || offline || isOffline()) return;
    if (Date.now() - Number(readStorage(RELOADED_KEY) ?? 0) < RELOAD_GUARD_MS) return;
    writeStorage(RELOADED_KEY, String(Date.now()));
    hardReload();
  }, [missingChunk, offline]);

  const unavailable = missingChunk && offline;
  return (
    <div className="cv-container py-12 sm:py-20">
      <section
        role="alert"
        aria-labelledby="error-title"
        className="mx-auto grid max-w-3xl gap-3 rounded-card border border-dashed border-line-strong px-6 py-10 shadow-[inset_3px_0_0_var(--danger)] sm:px-12 sm:py-14"
      >
        <h1 id="error-title" className="m-0 text-h1 text-ink">
          {unavailable ? t('offline.pageTitle') : t('errors.errorTitle')}
        </h1>
        <p className="m-0 max-w-prose text-body text-ink-2">{unavailable ? t('offline.pageText') : t('errors.errorDescription')}</p>
        {error.digest ? <p className="m-0 font-mono text-meta text-ink-2">{t('errors.reference', { digest: error.digest })}</p> : null}
        <div className="flex flex-wrap items-center gap-3 pt-3">
          <Button onClick={() => (missingChunk ? hardReload() : reset())}>{t('errors.retry')}</Button>
          <Link href={homeHref} className={buttonClasses({ variant: 'secondary' })}>
            {homeHref === '/' ? t('errors.backHome') : t('nav.today')}
          </Link>
        </div>
      </section>
    </div>
  );
}
