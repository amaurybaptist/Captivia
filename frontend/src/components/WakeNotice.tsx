'use client';

import { useTranslations } from 'next-intl';
import { useApiWaking } from '@/lib/wake';

/** Dit l'attente pendant le réveil de l'API, au-dessus de la barre d'onglets. */
export function WakeNotice() {
  const t = useTranslations('common');
  const waking = useApiWaking();
  // Région toujours présente : son changement est annoncé, pas seulement son apparition. Sans rôle
  // « status », pour ne pas se confondre avec les états propres aux pages.
  return (
    <div aria-live="polite" aria-atomic="true" className="noprint pointer-events-none fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md lg:bottom-6">
      {waking ? <p className="m-0 rounded-card border border-line-strong bg-surface px-4 py-3 text-center text-ui text-ink shadow-overlay">{t('apiWaking')}</p> : null}
    </div>
  );
}
