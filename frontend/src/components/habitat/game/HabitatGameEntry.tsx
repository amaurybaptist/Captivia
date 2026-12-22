'use client';

import { useTranslations } from 'next-intl';
import { Card, buttonClasses } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { GAME_PATH } from '@/lib/habitat/game/path';

/**
 * Entrée du jeu « Qu'est-ce qui cloche ? », à poser sur l'accueil du quiz. Autonome : ses textes
 * viennent de `habitatGame`, et elle ne charge ni la scène, ni les données des habitats.
 */
export default function HabitatGameEntry() {
  const t = useTranslations('habitatGame');
  return (
    <Card as="section" title={t('title')} titleId="habitat-game-entry">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="m-0 max-w-prose min-w-0 flex-1 basis-64 text-body text-ink">{t('intro')}</p>
        <Link href={GAME_PATH} className={buttonClasses({ variant: 'secondary', className: 'w-full sm:w-auto' })}>
          {t('play')}
        </Link>
      </div>
    </Card>
  );
}
