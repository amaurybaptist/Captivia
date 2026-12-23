'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { listCareShares, type CareShareState } from '@/lib/care-share';
import { Alert, buttonClasses } from '@/components/ui';

/**
 * Sur « Aujourd'hui », pendant une garde seulement : son nom, le dernier mot reçu et le chemin vers la
 * page. Sans garde en cours (ou sans réponse), rien.
 */
export function SitterBanner({ token }: { token: string | null }) {
  const t = useTranslations('careShare.today');
  const [active, setActive] = useState<CareShareState[]>([]);

  useEffect(() => {
    if (!token) return;
    let stale = false;
    const load = () => {
      listCareShares(token)
        .then((shares) => {
          if (!stale) setActive(shares.filter((share) => share.phase === 'active'));
        })
        .catch(() => undefined);
    };
    load();
    const onReturn = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      stale = true;
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [token]);

  if (active.length === 0) return null;
  const note = active
    .flatMap((share) => share.notes)
    .filter((entry) => entry.note.trim())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  return (
    <Alert
      severity="info"
      title={active.length === 1 ? t('one', { label: active[0].label }) : t('many', { count: active.length })}
      action={
        <Link href="/mes-animaux/garde" className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'min-h-11' })}>
          {t('open')}
        </Link>
      }
    >
      {note ? <p className="m-0 line-clamp-3 wrap-anywhere">{t('note', { note: note.note })}</p> : null}
    </Alert>
  );
}
