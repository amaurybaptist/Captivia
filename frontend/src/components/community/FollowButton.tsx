'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Plus } from 'lucide-react';
import { Button } from '@/components/ui';
import { communityErrorKey, type CommunityErrorKey } from '@/lib/community';
import { forgetFollowingFeed } from './communityMemory';

/**
 * « Suivre » / « Suivi » (membre ou thème) : bascule immédiate, rétablie si l'API refuse.
 * `name` complète le nom accessible du bouton, répété dans une liste.
 */
export default function FollowButton({
  following,
  name,
  onToggle,
  onChange,
  onError,
  size = 'sm',
}: {
  following: boolean;
  name: string;
  /** Appel de l'API ; `next` : l'état voulu. */
  onToggle: (next: boolean) => Promise<unknown>;
  onChange: (following: boolean) => void;
  onError: (key: CommunityErrorKey) => void;
  size?: 'sm' | 'md';
}) {
  const t = useTranslations('community.follow');
  const [pending, setPending] = useState<boolean | null>(null);
  const on = pending ?? following;

  const toggle = async () => {
    if (pending !== null) return;
    const next = !following;
    setPending(next);
    try {
      await onToggle(next);
      forgetFollowingFeed();
      onChange(next);
    } catch (err) {
      onError(communityErrorKey(err));
    } finally {
      setPending(null);
    }
  };

  return (
    <Button
      variant={on ? 'secondary' : 'primary'}
      size={size}
      aria-label={t(on ? 'onLabel' : 'offLabel', { name })}
      iconStart={on ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
      onClick={() => void toggle()}
    >
      {on ? t('on') : t('off')}
    </Button>
  );
}
