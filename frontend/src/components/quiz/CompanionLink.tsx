'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

/** La page de l'app qui prolonge une question « Comprendre son animal ». */
export default function CompanionLink({ href }: { href: string }) {
  const t = useTranslations('quiz.companion');
  const target = href.startsWith('/habitat') ? 'habitat' : href.startsWith('/dangers') ? 'dangers' : 'sheet';
  return (
    <Link href={href} className="inline-flex min-h-11 items-center text-ui font-medium text-accent-text underline underline-offset-2">
      {t(target)}
    </Link>
  );
}
