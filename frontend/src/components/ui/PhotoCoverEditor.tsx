'use client';

import { useRef, useState, type PointerEvent } from 'react';
import { useTranslations } from 'next-intl';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import Button from './Button';
import { clamp, DEFAULT_COVER, FULL_PHOTO, photoTravel, photoCoverStyle, type PhotoCover } from '@/lib/photo-cover';
import styles from './AnimalPhoto.module.css';


interface Props {
  src: string;
  alt: string;
  initial: PhotoCover;
  ratio: number;
  onSave: (cover: PhotoCover) => boolean;
}

export default function PhotoCoverEditor({ src, alt, initial, ratio, onSave }: Props) {
  const t = useTranslations('photoCover');
  const common = useTranslations('common');
  const photo = useTranslations('animals.photo');
  const [draft, setDraft] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const drag = useRef<{ id: number; startX: number; startY: number; x: number; y: number; travel: { x: number; y: number } } | null>(null);
  const img = useRef<HTMLImageElement>(null);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (draft.fit !== 'cover' || event.button !== 0 || !img.current || failed || drag.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    const travel = photoTravel(box.width, box.height, img.current.naturalWidth, img.current.naturalHeight, draft.zoom);
    drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: draft.x, y: draft.y, travel };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    setDraft((old) => ({
      ...old,
      x: current.travel.x > 0.1 ? clamp(current.x - (event.clientX - current.startX) / current.travel.x * 100, 0, 100) : current.x,
      y: current.travel.y > 0.1 ? clamp(current.y - (event.clientY - current.startY) / current.travel.y * 100, 0, 100) : current.y,
    }));
  }
  function stop(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }

  return (
    <Dialog.Content className={styles.coverEditor}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Dialog.Title className="m-0 font-display text-h3 font-semibold">{t('coverTitle')}</Dialog.Title>
          <Dialog.Description className="m-0 mt-1 text-ui text-ink-2">{t('coverHint')}</Dialog.Description>
        </div>
        <Dialog.Close className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-focus" aria-label={common('close')}>
          <X size={24} aria-hidden="true" />
        </Dialog.Close>
      </div>
      <div className={styles.coverStage} style={{ aspectRatio: ratio, width: `min(100%, 36rem, ${ratio * 43}dvh)` }}>
        {failed ? <p role="status" className="m-auto p-4 text-center text-ink-2">{photo('unavailable')}</p> : (
          <div className={styles.coverDrag} onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
            {/* eslint-disable-next-line @next/next/no-img-element -- image choisie par la personne, sans modification */}
            <img ref={img} src={src} alt={alt} draggable={false} onError={() => setFailed(true)} className={styles.previewImage} style={photoCoverStyle(draft)} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={draft.fit === 'cover' ? 'primary' : 'secondary'} size="md" aria-pressed={draft.fit === 'cover'} onClick={() => setDraft((old) => ({ ...old, fit: 'cover' }))}>{t('coverFill')}</Button>
        <Button type="button" variant={draft.fit === 'contain' ? 'primary' : 'secondary'} size="md" aria-pressed={draft.fit === 'contain'} onClick={() => setDraft(FULL_PHOTO)}>{t('coverFull')}</Button>
      </div>
      {draft.fit === 'cover' && !failed ? (
        <div className={styles.coverControls}>
          <label className={styles.coverRange}>{t('coverHorizontal')}<input type="range" min={0} max={100} step={1} value={Math.round(draft.x)} onChange={(e) => setDraft((old) => ({ ...old, x: Number(e.target.value) }))} /></label>
          <label className={styles.coverRange}>{t('coverVertical')}<input type="range" min={0} max={100} step={1} value={Math.round(draft.y)} onChange={(e) => setDraft((old) => ({ ...old, y: Number(e.target.value) }))} /></label>
          <label className={styles.coverRange}>{t('coverZoom')} <input type="range" min={100} max={200} step={5} value={Math.round(draft.zoom * 100)} aria-valuetext={t('coverZoomValue', { value: Math.round(draft.zoom * 100) })} onChange={(e) => setDraft((old) => ({ ...old, zoom: Number(e.target.value) / 100 }))} /></label>
          <Button variant="quiet" size="md" onClick={() => setDraft(DEFAULT_COVER)}>{t('coverReset')}</Button>
        </div>
      ) : null}
      {saveError ? <p role="alert" className="m-0 text-ui text-ink">{t('coverSaveError')}</p> : null}
      <p className="m-0 text-ui text-ink-2">{t('coverLocal')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Dialog.Close asChild><Button variant="secondary">{common('cancel')}</Button></Dialog.Close>
        <Button disabled={failed} onClick={() => { if (!onSave(draft)) setSaveError(true); }}>{common('save')}</Button>
      </div>
    </Dialog.Content>
  );
}
