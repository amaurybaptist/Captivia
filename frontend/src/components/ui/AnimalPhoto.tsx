'use client';

import { lazy, Suspense, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import * as Dialog from '@radix-ui/react-dialog';
import { Maximize2, Move, X } from 'lucide-react';
import AnimalSilhouette, { type SilhouetteKind } from './AnimalSilhouette';
import { cx } from './cx';
import styles from './AnimalPhoto.module.css';
import { coverKey, coverSource, FULL_PHOTO, getPhotoCoverRaw, readPhotoCover, savePhotoCover, subscribePhotoCover, photoCoverStyle } from '@/lib/photo-cover';

const PhotoCoverEditor = lazy(() => import('./PhotoCoverEditor'));

export interface AnimalPhotoSource {
  src: string;
  alt: string;
  /** Libellé de l'action, distinct du lien vers le carnet. */
  openLabel: string;
  unavailableLabel: string;
}

interface AnimalPhotoProps extends AnimalPhotoSource {
  className?: string;
  fallbackKind?: SilhouetteKind;
  fallback?: ReactNode;
  compact?: boolean;
  priority?: boolean;
  /** Identifiant du carnet : le cadrage est mémorisé par animal et image sur cet appareil. */
  animalId?: string;
  editableCover?: boolean;
}

function FullPhoto({ src, alt, unavailableLabel }: Omit<AnimalPhotoSource, 'openLabel'>) {
  const [unavailable, setUnavailable] = useState(false);
  return (
    <div className={styles.fullFrame}>
      {unavailable ? (
        <p role="status" className="m-auto p-4 text-center text-ink-2">{unavailableLabel}</p>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- adresse ou data URL de l'utilisateur, sans optimisation serveur
        <img src={src} alt={alt} onError={() => setUnavailable(true)} className={styles.fullImage} />
      )}
    </div>
  );
}

/**
 * Photo de l'animal : grande couverture ajustable, sans modifier l'image d'origine.
 * Le bouton, frère des liens vers la fiche, ouvre la même photo entière dans une modale accessible.
 * Aucune télétransmission supplémentaire, ni duplicata dans le DOM avant l'ouverture.
 */
export default function AnimalPhoto(props: AnimalPhotoProps) {
  return <AnimalPhotoView key={`${props.animalId ?? ""}:${props.src}`} {...props} />;
}

function AnimalPhotoView({
  src, alt, openLabel, unavailableLabel, className, fallbackKind = 'other', fallback, compact = false, priority = false, animalId, editableCover = false,
}: AnimalPhotoProps) {
  const t = useTranslations('common');
  const photoT = useTranslations('photoCover');
  const [failed, setFailed] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [ratio, setRatio] = useState(1);
  const frame = useRef<HTMLDivElement>(null);
  const key = animalId ? coverKey(animalId) : undefined;
  const source = useMemo(() => coverSource(src), [src]);
  const raw = useSyncExternalStore(subscribePhotoCover, () => getPhotoCoverRaw(key), () => null);
  const cover = key ? readPhotoCover(raw, source) : FULL_PHOTO;
  return (
    <div ref={frame} className={cx('relative min-w-0 overflow-hidden bg-sunken', className)}>
      {failed ? (
        <>
          {fallback ?? (
            <div className="absolute inset-0 grid place-items-center text-ink-2">
              <AnimalSilhouette kind={fallbackKind} size={compact ? 30 : 72} className="max-h-[70%] max-w-[70%]" />
            </div>
          )}
          <span className="sr-only">{unavailableLabel}</span>
        </>
      ) : (
        <>
        <Dialog.Root>
          <Dialog.Trigger asChild>
            <button type="button" aria-label={openLabel} title={openLabel} className={styles.trigger}>
              {/* eslint-disable-next-line @next/next/no-img-element -- adresse ou data URL de l'utilisateur, sans optimisation serveur */}
              <img src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} className={styles.previewImage} style={photoCoverStyle(cover)} />
              <span className={cx(styles.expand, compact && styles.compactExpand)} aria-hidden="true">
                <Maximize2 size={compact ? 11 : 18} />
              </span>
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim" />
            <Dialog.Content aria-describedby={undefined} className={cx('fixed inset-0 z-50 grid bg-paper text-ink pt-safe pb-safe', styles.viewer)}>
              <div className="flex min-w-0 items-center gap-2 px-4 py-2">
                <Dialog.Title className="m-0 min-w-0 flex-1 break-words font-display text-h4 font-semibold">{alt}</Dialog.Title>
                <Dialog.Close className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-focus" aria-label={t('close')}>
                  <X size={24} aria-hidden="true" />
                </Dialog.Close>
              </div>
              <FullPhoto src={src} alt={alt} unavailableLabel={unavailableLabel} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        {editableCover && !compact && key ? (
          <Dialog.Root open={editorOpen} onOpenChange={(open) => {
            if (open && frame.current) {
              const box = frame.current.getBoundingClientRect();
              setRatio(box.width > 0 && box.height > 0 ? box.width / box.height : 1);
            }
            setEditorOpen(open);
          }}>
            <Dialog.Trigger asChild>
              <button type="button" className={styles.coverButton} aria-label={photoT('coverAction', { name: alt })}>
                <Move size={18} aria-hidden="true" />
                <span>{photoT('coverButton')}</span>
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim" />
              {editorOpen ? <Suspense fallback={
                <Dialog.Content className={styles.coverEditor} aria-describedby={undefined}>
                  <Dialog.Title className="font-display text-h4">{photoT('coverTitle')}</Dialog.Title>
                  <p role="status">{t('loading')}</p>
                  <Dialog.Close className="min-h-11 text-accent-text">{t('close')}</Dialog.Close>
                </Dialog.Content>
              }><PhotoCoverEditor src={src} alt={alt} initial={cover} ratio={ratio} onSave={(next) => {
                if (!savePhotoCover(key, source, next)) return false;
                setEditorOpen(false);
                return true;
              }} /></Suspense> : null}
            </Dialog.Portal>
          </Dialog.Root>
        ) : null}
        </>
      )}
    </div>
  );
}
