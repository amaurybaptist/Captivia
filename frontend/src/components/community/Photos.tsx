'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Expand } from 'lucide-react';
import { Figure, cx, type FigureRatio } from '@/components/ui';
import { photoAlt, type CommunityMedia, type CommunityPost } from '@/lib/community';
import PhotoViewer from './PhotoViewer';
import { useMediaSource } from './useMediaSource';

const RATIOS: [Exclude<FigureRatio, 'fill'>, number][] = [
  ['3/4', 3 / 4],
  ['1/1', 1],
  ['4/3', 4 / 3],
  ['3/2', 3 / 2],
  ['16/9', 16 / 9],
];

/** Grand écran : une photo haute tient dans la fenêtre, centrée sur le papier creusé, plutôt que d'en déborder. */
const TALL: Partial<Record<FigureRatio, string>> = { '3/4': 'w-full sm:mx-auto sm:max-w-[26rem]', '1/1': 'w-full sm:mx-auto sm:max-w-[34rem]' };

/** Cadre le plus proche du format de la photo, parmi ceux de `Figure` : la place est réservée, presque rien n'est coupé. */
export function closestRatio(media: Pick<CommunityMedia, 'width' | 'height'>): Exclude<FigureRatio, 'fill'> {
  const value = media.width > 0 && media.height > 0 ? media.width / media.height : 4 / 3;
  // Distance en proportion : 3/4 est aussi loin de 1 que 4/3.
  return RATIOS.reduce((best, candidate) => (Math.abs(Math.log(candidate[1] / value)) < Math.abs(Math.log(best[1] / value)) ? candidate : best))[0];
}

function usePhotoAlts(post: CommunityPost): string[] {
  const t = useTranslations('community');
  const locale = useLocale();
  const labels = {
    photoOf: (n: number, total: number) => t('photo.position', { n, total }),
    byAuthor: (handle: string) => t('photo.byAuthor', { handle }),
    fallback: t('photo.fallback'),
  };
  return post.media.map((_, index) => photoAlt(post, index, post.media.length, labels, locale));
}

interface MediaProps {
  media: CommunityMedia;
  hidden: boolean;
  token: string;
  alt: string;
}

function GridPhoto({ media, hidden, token, alt, ratio, sizes, className }: MediaProps & { ratio: FigureRatio; sizes: string; className?: string }) {
  const src = useMediaSource(media.url, { hidden, token });
  // Bord à bord dans la carte : les coins arrondis de `.cv-photo` y laisseraient des encoches.
  const frame = cx('[&_.cv-photo]:rounded-none', className);
  return src ? (
    <Figure key={src} userPhoto src={src} alt={alt} ratio={ratio} fallbackKind="other" className={frame} sizes={sizes} />
  ) : (
    <Figure alt={alt} ratio={ratio} fallbackKind="other" className={frame} />
  );
}

/**
 * Photos d'une publication (1 à 4), sans crédit (photos des membres). Une photo seule garde son
 * format ; à plusieurs, une grille régulière. `zoomable` : chaque vignette ouvre la photo entière.
 */
export function PhotoGrid({ post, token, zoomable = false }: { post: CommunityPost; token: string; zoomable?: boolean }) {
  const t = useTranslations('community');
  const alts = usePhotoAlts(post);
  const [viewing, setViewing] = useState<number | null>(null);
  const media = post.media.slice(0, 4);
  if (media.length === 0) return null;
  const hidden = post.status !== 'VISIBLE';
  const wide = (index: number) => media.length === 1 || (media.length === 3 && index === 0);
  const ratioFor = (index: number): FigureRatio => {
    if (media.length === 1) return closestRatio(media[0]);
    if (media.length === 2) return media.every((m) => m.width >= m.height) ? '1/1' : '3/4';
    return wide(index) ? '16/9' : '4/3';
  };

  const single = media.length === 1 ? TALL[ratioFor(0)] : undefined;

  return (
    <>
      <div className={cx('grid gap-1', media.length > 1 && 'grid-cols-2', single && 'bg-sunken')}>
        {media.map((m, index) => {
          const photo = (
            <GridPhoto media={m} hidden={hidden} token={token} alt={alts[index]} ratio={ratioFor(index)} sizes="(min-width: 1024px) 640px, 100vw" />
          );
          const span = wide(index) && media.length > 1 ? 'col-span-2' : single;
          return zoomable ? (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewing(index)}
              aria-label={t('photo.open', { alt: alts[index] })}
              className={cx('group relative block w-full cursor-zoom-in border-0 bg-transparent p-0 text-left', span)}
            >
              {photo}
              <span
                aria-hidden="true"
                className="absolute right-2 bottom-2 inline-flex size-8 items-center justify-center rounded-control border border-line bg-surface text-ink-2 transition-colors group-hover:text-ink"
              >
                <Expand size={16} />
              </span>
            </button>
          ) : (
            <div key={m.id} className={span}>
              {photo}
            </div>
          );
        })}
      </div>
      {zoomable ? <PhotoViewer post={post} alts={alts} token={token} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} /> : null}
    </>
  );
}
