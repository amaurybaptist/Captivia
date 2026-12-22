'use client';

import { useState, type ComponentProps } from 'react';
import { Link } from '@/i18n/navigation';

/**
 * Lien vers une page lourde depuis une page légère : rien n'est préchargé à l'affichage, seulement
 * quand un doigt, une souris ou le clavier s'en approche. L'accueil n'embarque donc plus le code et
 * les textes de l'app pour qui ne fait que lire.
 */
export function IntentLink(props: Omit<ComponentProps<typeof Link>, 'prefetch' | 'onPointerEnter' | 'onTouchStart' | 'onFocus'>) {
  const [near, setNear] = useState(false);
  const approach = () => setNear(true);
  return <Link {...props} prefetch={near ? null : false} onPointerEnter={approach} onTouchStart={approach} onFocus={approach} />;
}
