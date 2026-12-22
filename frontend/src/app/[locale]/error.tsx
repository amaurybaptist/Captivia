'use client';

import { MarketingFrame } from '@/components/frames/MarketingFrame';
import { ErrorNotice, type ErrorNoticeProps } from '@/components/ErrorNotice';

/**
 * Erreur de rendu hors de l'app (rendue dans le layout [locale], à la place du layout du groupe
 * touché) : elle apporte son propre cadre. Les pages de l'app ont la leur, dans `AppShell`.
 */
export default function LocaleError(props: Omit<ErrorNoticeProps, 'homeHref'>) {
  return (
    <MarketingFrame>
      <ErrorNotice {...props} homeHref="/" />
    </MarketingFrame>
  );
}
