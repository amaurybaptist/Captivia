'use client';

import type { MouseEvent, ReactNode } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from '@/i18n/navigation';
import { IntentLink } from '@/components/IntentLink';
import { readParkedGuests } from '@/lib/parked-guests';
import { readSessionEnd } from '@/lib/session-end';
import { useStartGuest } from './useStartGuest';

const APP_ENTRY = '/mes-animaux';

/**
 * Bouton « Commencer gratuitement » du site : la session sans compte est créée au clic, et la personne
 * arrive directement sur l'ajout de son animal. Jamais au chargement : un robot ne clique pas, et un
 * lien ouvert dans un autre onglet mène à l'écran d'entrée, qui propose les deux chemins.
 *
 * Quelqu'un qui a déjà un carnet ici (session, session tout juste terminée, animal gardé sur l'appareil)
 * passe par l'écran d'entrée au lieu d'en commencer un autre.
 */
export function StartGuestLink({ className, children }: { className?: string; children: ReactNode }) {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const { start, starting } = useStartGuest();

  const onClick = async (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (isLoading || user || readSessionEnd() || readParkedGuests().length > 0) return;
    e.preventDefault();
    if (starting) return;
    // En cas d'échec, l'écran d'entrée garde le bouton d'essai et la connexion.
    await start();
    router.push(APP_ENTRY);
  };

  return (
    <IntentLink href={APP_ENTRY} className={className} onClick={onClick} aria-busy={starting || undefined}>
      {children}
    </IntentLink>
  );
}

export default StartGuestLink;
