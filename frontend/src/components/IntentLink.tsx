'use client';

import { useState, type ComponentProps } from 'react';
import { createNavigation } from 'next-intl/navigation';
import { routing } from '../../i18n/routing';

const { Link: BaseLink } = createNavigation(routing);

/**
 * Le `Link` de l'app (`@/i18n/navigation`) : rien n'est préchargé à l'affichage, seulement quand un
 * doigt, une souris ou le clavier s'en approche. Les pages visées par les liens d'un écran pesaient
 * sinon autant que lui, textes compris, et le retardaient sur un téléphone.
 */
export function IntentLink({ prefetch, onPointerEnter, onTouchStart, onFocus, ...props }: ComponentProps<typeof BaseLink>) {
  const [near, setNear] = useState(false);
  return (
    <BaseLink
      {...props}
      prefetch={prefetch ?? (near ? null : false)}
      onPointerEnter={(event) => {
        setNear(true);
        onPointerEnter?.(event);
      }}
      onTouchStart={(event) => {
        setNear(true);
        onTouchStart?.(event);
      }}
      onFocus={(event) => {
        setNear(true);
        onFocus?.(event);
      }}
    />
  );
}
