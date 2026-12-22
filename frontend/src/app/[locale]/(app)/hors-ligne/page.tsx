'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { hardNavigate } from '@/lib/hard-navigate';
import { APP_HOME_PATH } from '@/lib/config';
import { requestedPage } from '@/lib/offline/requested-page';
import { Button, SectionHeader } from '@/components/ui';

const subscribe = (listener: () => void) => {
  window.addEventListener('popstate', listener);
  return () => window.removeEventListener('popstate', listener);
};

/** Page affichée par le service worker quand une page jamais ouverte est demandée sans réseau. */
export default function OfflinePage() {
  const t = useTranslations();
  const from = useSyncExternalStore(subscribe, () => requestedPage(window.location.search), () => APP_HOME_PATH);
  const retry = useCallback(() => hardNavigate(from), [from]);

  useEffect(() => {
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [retry]);

  const pages = [
    { href: APP_HOME_PATH, label: t('nav.today') },
    { href: '/agenda', label: t('nav.agenda') },
    { href: '/especes', label: t('nav.species') },
  ];
  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SectionHeader title={t('offline.pageTitle')} description={t('offline.pageText')} />
      <div>
        <Button onClick={retry}>{t('common.retry')}</Button>
      </div>
      <section aria-labelledby="offline-pages" className="grid gap-2">
        <h2 id="offline-pages" className="m-0 text-h4 text-ink">
          {t('offline.pageLinks')}
        </h2>
        <ul className="m-0 grid list-none gap-0 p-0">
          {pages.map((page) => (
            <li key={page.href} className="border-b border-line">
              <Link href={page.href} className="flex min-h-11 items-center text-accent-text underline underline-offset-2">
                {page.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
