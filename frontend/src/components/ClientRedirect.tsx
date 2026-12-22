'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';

/**
 * Ancienne adresse, gardée pour les liens déjà partagés. La redirection se fait dans la page :
 * l'app embarquée n'a pas de serveur pour la faire.
 */
export function ClientRedirect({ href }: { href: string }) {
  const t = useTranslations('common');
  const router = useRouter();
  useEffect(() => {
    router.replace(href);
  }, [router, href]);
  return (
    <div className="cv-container py-10">
      <p className="m-0 text-body text-ink-2" role="status">
        {t('movedText')}{' '}
        <Link href={href} replace>
          {t('movedLink')}
        </Link>
      </p>
    </div>
  );
}
