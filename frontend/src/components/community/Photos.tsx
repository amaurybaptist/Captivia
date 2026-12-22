'use client';

import { useLayoutEffect, useRef, useState, type TouchEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import { Figure, cx, type FigureRatio } from '@/components/ui';
import { photoAlt, type CommunityMedia, type CommunityPost } from '@/lib/community';
import { useMediaSource } from './useMediaSource';

const RATIOS: [Exclude<FigureRatio, 'fill'>, number][] = [
  ['3/4', 3 / 4],
  ['1/1', 1],
  ['4/3', 4 / 3],
  ['3/2', 3 / 2],
  ['16/9', 16 / 9],
];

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
  return src ? (
    <Figure key={src} userPhoto src={src} alt={alt} ratio={ratio} fallbackKind="other" className={className} sizes={sizes} />
  ) : (
    <Figure alt={alt} ratio={ratio} fallbackKind="other" className={className} />
  );
}

function ViewerPhoto({ media, hidden, token, alt }: MediaProps) {
  const src = useMediaSource(media.url, { hidden, token });
  if (!src) return <Figure alt={alt} ratio="1/1" fallbackKind="other" className="w-full max-w-sm" />;
  // eslint-disable-next-line @next/next/no-img-element -- photo entière, sans cadre à ratio fixe
  return <img src={src} alt={alt} width={media.width} height={media.height} className="size-full object-contain" />;
}

const SWIPE_PX = 48;

/** Photos en plein écran, entières : Échap, flèches du clavier, glissement du doigt ; le focus revient à la vignette. */
function PhotoViewer({ post, token, index, onIndex, onClose }: { post: CommunityPost; token: string; index: number | null; onIndex: (index: number) => void; onClose: () => void }) {
  const t = useTranslations('community');
  const tc = useTranslations('common');
  const alts = usePhotoAlts(post);
  const total = post.media.length;
  const returnFocus = useRef<HTMLElement | null>(null);
  const touchX = useRef<number | null>(null);
  const open = index !== null;
  useLayoutEffect(() => {
    if (open) returnFocus.current = document.activeElement as HTMLElement | null;
  }, [open]);

  const step = (delta: number) => {
    if (index !== null && index + delta >= 0 && index + delta < total) onIndex(index + delta);
  };
  const onTouchEnd = (event: TouchEvent) => {
    const start = touchX.current;
    touchX.current = null;
    // Deux doigts : agrandissement du navigateur, pas un changement de photo.
    if (start === null || event.touches.length > 0) return;
    const moved = event.changedTouches[0].clientX - start;
    if (Math.abs(moved) > SWIPE_PX) step(moved < 0 ? 1 : -1);
  };

  const caption = index === null ? null : post.media[index]?.alt?.trim();
  const arrow = 'inline-flex size-11 items-center justify-center rounded-control text-ink transition-colors hover:bg-sunken disabled:opacity-40';

  return (
    <Dialog.Root open={open} onOpenChange={(value) => !value && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (returnFocus.current?.isConnected) returnFocus.current.focus();
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') step(1);
            if (event.key === 'ArrowLeft') step(-1);
          }}
          className="pt-safe pb-safe fixed inset-0 z-50 grid grid-rows-[auto_minmax(0,1fr)_auto] bg-paper text-ink motion-safe:animate-[cv-fade-in_150ms_ease-out]"
        >
          <div className="flex items-center gap-4 px-4 py-2">
            <Dialog.Title className={cx('m-0 font-mono text-meta font-normal text-ink-2', total === 1 && 'sr-only')} aria-live="polite">
              {index !== null ? t('photo.position', { n: index + 1, total }) : ''}
            </Dialog.Title>
            <Dialog.Close className={cx(arrow, 'ml-auto')} aria-label={tc('close')}>
              <X size={22} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div
            className="flex min-h-0 items-center justify-center px-2 sm:px-16"
            onTouchStart={(event) => {
              touchX.current = event.touches.length === 1 ? event.touches[0].clientX : null;
            }}
            onTouchEnd={onTouchEnd}
          >
            {index !== null && post.media[index] ? (
              <ViewerPhoto key={post.media[index].id} media={post.media[index]} hidden={post.status !== 'VISIBLE'} token={token} alt={alts[index]} />
            ) : null}
          </div>
          <div className="flex min-h-14 items-center justify-between gap-4 px-4 py-2">
            {total > 1 ? (
              <button type="button" className={arrow} onClick={() => step(-1)} disabled={index === 0} aria-label={t('photo.previous')}>
                <ChevronLeft size={24} aria-hidden="true" />
              </button>
            ) : null}
            <p dir="auto" className="m-0 max-h-24 min-w-0 flex-1 overflow-y-auto text-center text-ui break-words text-ink-2">
              {caption}
            </p>
            {total > 1 ? (
              <button type="button" className={arrow} onClick={() => step(1)} disabled={index === total - 1} aria-label={t('photo.next')}>
                <ChevronRight size={24} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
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

  return (
    <>
      <div className={cx('grid gap-1', media.length > 1 && 'grid-cols-2')}>
        {media.map((m, index) => {
          const photo = (
            <GridPhoto media={m} hidden={hidden} token={token} alt={alts[index]} ratio={ratioFor(index)} sizes="(min-width: 1024px) 640px, 100vw" />
          );
          const span = wide(index) && media.length > 1 ? 'col-span-2' : undefined;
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
      {zoomable ? <PhotoViewer post={post} token={token} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} /> : null}
    </>
  );
}
