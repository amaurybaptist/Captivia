'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonClasses, type ButtonVariant } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { dangersPath, type DangerGroup } from '@/lib/dangers/groups';

/**
 * Raccourci vers « Est-ce dangereux pour lui ? », déjà réglé sur le groupe de l'animal. Autonome : aucune
 * donnée chargée ici. Groupe d'une espèce : `dangerGroupOf` (`@/lib/dangers/groups`).
 */
export function DangersLink({ group, variant = 'secondary', className }: { group?: DangerGroup | null; variant?: ButtonVariant; className?: string }) {
  const t = useTranslations('dangers.link');
  return (
    <Link href={dangersPath(group)} className={buttonClasses({ variant, wrap: true, className })}>
      <TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
      {t('label')}
    </Link>
  );
}

export default DangersLink;
