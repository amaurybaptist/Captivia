'use client';

import { MessageCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonClasses } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { Link } from '@/i18n/navigation';
import { communityTopicPath } from '@/lib/platform';
import { useCommunityAvailability } from './useCommunityAvailability';

/** De la fiche d'une espèce vers son thème : seulement quand la communauté est ouverte à cette personne. */
export default function SpeciesTopicLink({ speciesId }: { speciesId: number }) {
  const t = useTranslations('species');
  const { user } = useAuth();
  if (useCommunityAvailability(Boolean(user)) !== 'available') return null;
  return (
    <Link href={communityTopicPath(speciesId)} className={buttonClasses({ variant: 'quiet', wrap: true })}>
      <MessageCircle size={18} strokeWidth={1.75} aria-hidden="true" />
      {t('communityTopic')}
    </Link>
  );
}
