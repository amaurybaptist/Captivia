'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Badge, IucnBadge } from '@/components/ui';
import { placeOf } from '@/lib/place';
import { speciesPath } from '@/lib/platform';
import { groupLabelKey, speciesDisplayName, type SpeciesSummary } from '@/lib/species';
import { PhotoCreditLinks } from './PhotoCredits';
import { SpeciesName } from './SpeciesName';
import { SpeciesPhotoFigure } from './SpeciesPhotoFigure';
import { useSpeciesPhoto } from './useSpeciesPhoto';

/** Vrai dès que l'élément approche du viewport (la vignette n'est demandée qu'à ce moment). */
function useNearViewport<T extends Element>() {
  const ref = useRef<T>(null);
  // Sans IntersectionObserver (très vieux navigateurs, tests), la vignette est demandée d'emblée.
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: '300px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);
  return [ref, near] as const;
}

/**
 * Carte d'un résultat de recherche : vignette (photo créditée ou silhouette), nom, binôme latin,
 * groupe et statut UICN. Toute la carte mène à la fiche (lien étiré) ; les liens du crédit
 * photo restent cliquables au-dessus.
 */
export function SpeciesCard({ species }: { species: SpeciesSummary }) {
  const t = useTranslations();
  const locale = useLocale();
  const [ref, near] = useNearViewport<HTMLLIElement>();
  const photo = useSpeciesPhoto(species.id, near, { latin: species.latin, commonNameFr: species.commonNameFr });
  const display = speciesDisplayName(locale, species.commonNameFr, species.latin, species.names);
  const groupLabel = species.group ? t(groupLabelKey(species.group, species.silhouette)) : null;
  const ready = photo.status === 'ready' ? photo.photo : null;

  return (
    <li
      ref={ref}
      data-testid="species-card"
      data-place={placeOf(species.silhouette)}
      className="relative grid grid-cols-[7rem_minmax(0,1fr)] overflow-hidden rounded-card bg-tint text-ink sm:grid-cols-1 sm:content-start"
    >
      <SpeciesPhotoFigure
        state={photo}
        alt={t('speciesSearch.photoAlt', { name: display.name })}
        fallbackKind={species.silhouette}
        ratio="fill"
        sizes="(min-width: 1024px) 18rem, (min-width: 640px) 45vw, 7rem"
        creditPlacement="external"
        className="h-full min-h-28 [&_.cv-photo]:rounded-none sm:aspect-[3/2] sm:h-auto sm:min-h-0 sm:w-full"
      />
      <div className="grid min-w-0 content-start gap-1 px-4 py-3">
        <h3 className="m-0 text-h4 leading-snug">
          <Link
            href={speciesPath(species.id)}
            className="text-ink no-underline hover:underline after:absolute after:inset-0 after:rounded-card after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus"
          >
            <SpeciesName display={display} />
          </Link>
        </h3>
        {!display.isLatin ? (
          <p className="m-0 truncate text-ui text-ink-2">
            <i lang="la" className="latin">
              {species.latin}
            </i>
          </p>
        ) : null}
        {groupLabel || species.iucn || species.euInvasive ? (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            {groupLabel ? <span className="text-meta text-ink-2">{groupLabel}</span> : null}
            {species.iucn ? <IucnBadge category={species.iucn} label={t(`species.iucn.${species.iucn}`)} showLabel={false} /> : null}
            {species.euInvasive ? <Badge tone="warn">{t('species.euInvasive.short')}</Badge> : null}
          </div>
        ) : null}
        {ready ? (
          <p className="relative z-10 m-0 mt-1 font-mono text-meta break-words text-ink-2">
            {t('speciesSearch.photoBy')} <PhotoCreditLinks photo={ready} />
          </p>
        ) : null}
      </div>
    </li>
  );
}

export default SpeciesCard;
