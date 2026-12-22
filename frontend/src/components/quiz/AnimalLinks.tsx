'use client';

import { useTranslations } from 'next-intl';
import { ExternalLink } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { speciesPath } from '@/lib/platform';
import type { QuizAnimal } from '@/lib/quiz/types';

const LINK = 'inline-flex min-h-11 items-center text-ui font-medium text-accent-text underline underline-offset-2';

/** Où vérifier une explication ou lire davantage : la fiche Captivia d'abord, puis des sources externes. */
export default function AnimalLinks({ animal }: { animal: QuizAnimal }) {
  const t = useTranslations('quiz');
  return (
    <ul aria-label={t('readMore', { animal: animal.name })} className="m-0 flex list-none flex-wrap gap-x-5 p-0">
      {animal.sheetId ? (
        <li>
          <Link href={speciesPath(animal.sheetId)} className={LINK}>
            {t('sheet')}
          </Link>
        </li>
      ) : null}
      <li>
        <ExternalLink href={animal.wikipediaUrl} className={LINK}>
          {t('wikipedia')}
        </ExternalLink>
      </li>
      {animal.adwUrl ? (
        <li>
          <ExternalLink href={animal.adwUrl} hrefLang="en" className={LINK}>
            {t('adw')}
          </ExternalLink>
        </li>
      ) : null}
    </ul>
  );
}
