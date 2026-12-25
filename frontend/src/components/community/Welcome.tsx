'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Button, Card, buttonClasses } from '@/components/ui';
import { useCommunity } from './CommunityGate';

const KEY = 'captivia.community.welcome';

function seen(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    // Stockage bloqué : la présentation reviendrait à chaque visite, mieux vaut s'en passer.
    return true;
  }
}

/** Premier passage dans le fil : l'accueil est-il à montrer, et comment le refermer pour de bon. */
export function useWelcome() {
  const [open, setOpen] = useState(() => !seen());
  const dismiss = () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      // non mémorisé
    }
    setOpen(false);
  };
  return { open, dismiss };
}

/** Premier passage : trois repères, une action, et c'est tout. Remplace l'invitation à créer un profil. */
export default function Welcome({ onDismiss }: { onDismiss: () => void }) {
  const t = useTranslations('community');
  const { me, isGuest } = useCommunity();
  const needsProfile = !isGuest && !me.profile && !me.reasons.includes('EMAIL_NOT_VERIFIED');
  return (
    <Card as="section" tone="sunken" padding="md" title={t('welcome.title')} titleId="bienvenue">
      <ul className="m-0 grid list-none gap-3 p-0">
        {(['read', 'follow', 'private'] as const).map((key) => (
          <li key={key} className="border-t border-line pt-3 text-body text-ink-2">
            {t(`welcome.${key}`)}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        {needsProfile ? (
          <Link href="/communaute/profil" className={buttonClasses({ size: 'sm' })}>
            {t('actions.createProfile')}
          </Link>
        ) : null}
        <Button variant="secondary" size="sm" onClick={onDismiss}>
          {t('welcome.dismiss')}
        </Button>
      </div>
    </Card>
  );
}
