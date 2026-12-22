'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown } from 'lucide-react';
import { ExternalLink, LicenseLabel } from '@/components/ui';
import type { SpeciesPhoto } from '@/lib/species';

const LINK = 'text-ink-2 underline decoration-1 underline-offset-2';

/** Auteur et licence d'une photo, liens compris. */
export function PhotoCreditLinks({ photo }: { photo: SpeciesPhoto }) {
  return (
    <>
      <ExternalLink href={photo.sourceUrl} className={LINK}>
        {photo.author}
      </ExternalLink>
      {' · '}
      <ExternalLink href={photo.license.url} rel="license" className={LINK}>
        <LicenseLabel license={photo.license.label} />
      </ExternalLink>
    </>
  );
}

/**
 * Crédits des photos d'une liste de choix, réunis dessous : on ne choisit pas un animal au milieu
 * de liens sortants. Toute photo montrée dans la liste doit y figurer.
 */
export function PhotoCredits({ entries, className }: { entries: Array<{ id: number; name: ReactNode; photo: SpeciesPhoto }>; className?: string }) {
  const t = useTranslations();
  if (entries.length === 0) return null;
  return (
    <details className={className}>
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-meta text-ink-2 [&::-webkit-details-marker]:hidden">
        <span>{t('speciesSearch.photoCredits')}</span>
        <ChevronDown size={14} strokeWidth={2} aria-hidden="true" className="transition-transform motion-reduce:transition-none [details[open]_&]:rotate-180" />
      </summary>
      <ul className="m-0 grid list-none gap-2 p-0 pb-3 text-meta text-ink-2 sm:grid-cols-2">
        {entries.map(({ id, name, photo }) => (
          <li key={id} className="break-words">
            {name} · <PhotoCreditLinks photo={photo} />
          </li>
        ))}
      </ul>
    </details>
  );
}
