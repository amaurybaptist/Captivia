'use client';

import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref, type TouchEvent, type TouchList } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Figure, cx } from '@/components/ui';
import type { CommunityMedia, CommunityPost } from '@/lib/community';
import { useMediaSource } from './useMediaSource';

const SWIPE_PX = 48;
const MAX_SCALE = 4;
/** Agrandissement du bouton, du double appui et du double clic. */
const STEP_SCALE = 2.5;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 32;

interface Zoomer {
  toggle: () => void;
}

interface Point {
  x: number;
  y: number;
}

const middle = (touches: TouchList): Point => ({ x: (touches[0].clientX + touches[1].clientX) / 2, y: (touches[0].clientY + touches[1].clientY) / 2 });
const spread = (touches: TouchList): number => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

/**
 * Photo entière, que l'on agrandit (bouton, double appui, pincement) puis que l'on parcourt en la
 * faisant défiler. L'endroit touché reste sous le doigt.
 */
function ZoomablePhoto({
  ref,
  media,
  hidden,
  token,
  alt,
  scale,
  onScale,
  onSwipe,
}: {
  ref: Ref<Zoomer>;
  media: CommunityMedia;
  hidden: boolean;
  token: string;
  alt: string;
  scale: number;
  onScale: (scale: number) => void;
  onSwipe: (delta: 1 | -1) => void;
}) {
  const src = useMediaSource(media.url, { hidden, token });
  const box = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const swipeFrom = useRef<number | null>(null);
  const pinch = useRef<{ spread: number; scale: number } | null>(null);
  const lastTap = useRef<(Point & { at: number }) | null>(null);
  const touchedAt = useRef(0);
  /** Point de la photo (en fractions) à garder sous un point de l'écran après un changement d'échelle. */
  const anchor = useRef<{ fx: number; fy: number; at: Point } | null>(null);
  const [fitted, setFitted] = useState<{ width: number; height: number } | null>(null);
  const zoomed = scale > 1;

  const zoomTo = (next: number, at?: Point) => {
    const frame = box.current?.getBoundingClientRect();
    const shown = image.current?.getBoundingClientRect();
    if (!frame || !shown) return;
    const clamped = Math.min(MAX_SCALE, Math.max(1, next));
    const point = at ?? { x: frame.left + frame.width / 2, y: frame.top + frame.height / 2 };
    let area = { left: shown.left, top: shown.top, width: shown.width, height: shown.height };
    if (!zoomed) {
      // `object-contain` : la photo est plus petite que son cadre ; sa taille réelle sert de base.
      const width = media.width || image.current?.naturalWidth || shown.width;
      const height = media.height || image.current?.naturalHeight || shown.height;
      const ratio = Math.min(shown.width / width, shown.height / height) || 1;
      area = { left: shown.left + (shown.width - width * ratio) / 2, top: shown.top + (shown.height - height * ratio) / 2, width: width * ratio, height: height * ratio };
      setFitted({ width: area.width, height: area.height });
    }
    const fraction = (value: number, start: number, size: number) => (size > 0 ? Math.min(1, Math.max(0, (value - start) / size)) : 0.5);
    anchor.current = { fx: fraction(point.x, area.left, area.width), fy: fraction(point.y, area.top, area.height), at: point };
    onScale(clamped);
  };
  useImperativeHandle(ref, () => ({ toggle: () => zoomTo(zoomed ? 1 : STEP_SCALE) }));

  useLayoutEffect(() => {
    const kept = anchor.current;
    const frame = box.current;
    anchor.current = null;
    if (!kept || !frame || !image.current) return;
    const shown = image.current.getBoundingClientRect();
    frame.scrollLeft += shown.left + kept.fx * shown.width - kept.at.x;
    frame.scrollTop += shown.top + kept.fy * shown.height - kept.at.y;
  }, [scale]);

  const onTouchStart = (event: TouchEvent) => {
    if (event.touches.length === 2) {
      swipeFrom.current = null;
      pinch.current = { spread: spread(event.touches), scale };
      return;
    }
    swipeFrom.current = event.touches.length === 1 ? event.touches[0].clientX : null;
  };
  const onTouchMove = (event: TouchEvent) => {
    const start = pinch.current;
    if (!start || event.touches.length !== 2 || start.spread === 0) return;
    zoomTo(start.scale * (spread(event.touches) / start.spread), middle(event.touches));
  };
  const onTouchEnd = (event: TouchEvent) => {
    touchedAt.current = event.timeStamp;
    if (pinch.current) {
      if (event.touches.length < 2) pinch.current = null;
      return;
    }
    const start = swipeFrom.current;
    swipeFrom.current = null;
    if (start === null || event.touches.length > 0) return;
    const { clientX: x, clientY: y } = event.changedTouches[0];
    const moved = x - start;
    if (Math.abs(moved) > SWIPE_PX) {
      lastTap.current = null;
      // Agrandie, la photo se parcourt : le glissement la fait défiler.
      if (!zoomed) onSwipe(moved < 0 ? 1 : -1);
      return;
    }
    const previous = lastTap.current;
    const double = previous !== null && event.timeStamp - previous.at < DOUBLE_TAP_MS && Math.hypot(x - previous.x, y - previous.y) < DOUBLE_TAP_PX;
    lastTap.current = double ? null : { x, y, at: event.timeStamp };
    if (double) zoomTo(zoomed ? 1 : STEP_SCALE, { x, y });
  };

  if (!src) {
    return (
      <div className="flex size-full items-center justify-center">
        <Figure alt={alt} ratio="1/1" fallbackKind="other" className="w-full max-w-sm" />
      </div>
    );
  }
  return (
    <div
      ref={box}
      className="flex size-full touch-pan-x touch-pan-y overflow-auto overscroll-contain"
      // Agrandie, la photo se parcourt aussi au clavier : la zone qui défile prend le focus.
      tabIndex={zoomed ? 0 : undefined}
      role={zoomed ? 'group' : undefined}
      aria-label={zoomed ? alt : undefined}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onDoubleClick={(event) => {
        // Un double appui du doigt produit aussi un double clic : une seule bascule.
        if (event.timeStamp - touchedAt.current < DOUBLE_TAP_MS * 2) return;
        zoomTo(zoomed ? 1 : STEP_SCALE, { x: event.clientX, y: event.clientY });
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- photo entière, sans cadre à ratio fixe */}
      <img
        ref={image}
        src={src}
        alt={alt}
        width={media.width}
        height={media.height}
        draggable={false}
        className={zoomed ? 'm-auto max-w-none shrink-0' : 'size-full cursor-zoom-in object-contain'}
        style={zoomed && fitted ? { width: fitted.width * scale, height: fitted.height * scale } : undefined}
      />
    </div>
  );
}

/** Photos en plein écran, entières : Échap, flèches du clavier, glissement du doigt ; le focus revient à la vignette. */
export default function PhotoViewer({
  post,
  alts,
  token,
  index,
  onIndex,
  onClose,
}: {
  post: CommunityPost;
  /** Texte alternatif de chaque photo. */
  alts: string[];
  token: string;
  index: number | null;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations('community');
  const tc = useTranslations('common');
  const total = post.media.length;
  const returnFocus = useRef<HTMLElement | null>(null);
  const zoomer = useRef<Zoomer>(null);
  const [scale, setScale] = useState(1);
  const open = index !== null;
  const zoomed = scale > 1;
  useLayoutEffect(() => {
    if (open) returnFocus.current = document.activeElement as HTMLElement | null;
  }, [open]);

  const step = (delta: 1 | -1) => {
    if (index === null || index + delta < 0 || index + delta >= total) return;
    setScale(1);
    onIndex(index + delta);
  };
  const close = () => {
    setScale(1);
    onClose();
  };

  const photo = index === null ? undefined : post.media[index];
  const caption = photo?.alt?.trim();
  const arrow = 'inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink transition-colors hover:bg-sunken disabled:opacity-40';
  const ZoomIcon = zoomed ? ZoomOut : ZoomIn;

  return (
    <Dialog.Root open={open} onOpenChange={(value) => !value && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (returnFocus.current?.isConnected) returnFocus.current.focus();
          }}
          onKeyDown={(event) => {
            // Agrandie : les flèches font défiler la photo.
            if (zoomed) return;
            if (event.key === 'ArrowRight') step(1);
            if (event.key === 'ArrowLeft') step(-1);
          }}
          className="pt-safe pb-safe fixed inset-0 z-50 grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] bg-paper text-ink motion-safe:animate-[cv-fade-in_150ms_ease-out]"
        >
          <div className="flex items-center gap-2 px-4 py-2">
            <Dialog.Title className={cx('m-0 font-mono text-meta font-normal text-ink-2', total === 1 && 'sr-only')} aria-live="polite">
              {index !== null ? t('photo.position', { n: index + 1, total }) : ''}
            </Dialog.Title>
            <button type="button" className={cx(arrow, 'ml-auto')} aria-pressed={zoomed} aria-label={t('photo.zoom')} title={t('photo.zoom')} onClick={() => zoomer.current?.toggle()}>
              <ZoomIcon size={22} aria-hidden="true" />
            </button>
            <Dialog.Close className={arrow} aria-label={tc('close')}>
              <X size={22} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 min-w-0 px-2 sm:px-16">
            {photo && index !== null ? (
              <ZoomablePhoto
                key={photo.id}
                ref={zoomer}
                media={photo}
                hidden={post.status !== 'VISIBLE'}
                token={token}
                alt={alts[index]}
                scale={scale}
                onScale={setScale}
                onSwipe={step}
              />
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
