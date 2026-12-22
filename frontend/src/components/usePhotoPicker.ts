'use client';

import { useEffect, useRef, type ChangeEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { isNative } from '@/lib/platform';
import { isPhotoAccessDeniedError, pickNativePhoto } from '@/lib/native-photo';
import { forgetPhoto, onRecoveredPhoto, rememberPhoto, type PhotoTarget } from '@/lib/pending-photo';

interface PhotoPickerOptions<C> {
  /** Image choisie (fichier du navigateur ou photo native), avec le contexte passé à `open`. */
  onFile: (file: Blob, context: C | undefined) => void | Promise<void>;
  /** Message traduit à afficher (accès refusé, lecture impossible). */
  onError?: (message: string) => void;
  /**
   * Destination de la photo, pour la retrouver si Android ferme l'app pendant la prise de vue
   * (`pending-photo.ts`). À ne donner qu'une fois l'écran prêt à recevoir la photo.
   */
  target?: PhotoTarget;
}

/**
 * Choix d'une photo (W6-05). Web : clic sur l'`<input type="file">` (inchangé) ; app native :
 * feuille « Prendre une photo / Choisir dans la galerie » de `@capacitor/camera`.
 *
 * Rendre `<input ref={inputRef} type="file" accept="image/*" onChange={onChange} … />` et
 * appeler `open(context)` au clic sur le bouton.
 */
export function usePhotoPicker<C = undefined>({ onFile, onError, target }: PhotoPickerOptions<C>) {
  const t = useTranslations('photoPicker');
  const userId = useAuth().user?.id;
  const inputRef = useRef<HTMLInputElement>(null);
  const contextRef = useRef<C | undefined>(undefined);

  // Photo prise avant un redémarrage de l'app : reçue par l'écran qui l'attendait.
  const receive = useRef(onFile);
  useEffect(() => {
    receive.current = onFile;
  });
  const targetKind = target?.kind;
  const targetId = target?.kind === 'animal' ? target.id : '';
  useEffect(() => {
    if (!isNative() || !userId || !targetKind) return;
    const expected: PhotoTarget = targetKind === 'animal' ? { kind: 'animal', id: targetId } : { kind: targetKind };
    return onRecoveredPhoto(userId, expected, (blob) => void receive.current(blob, undefined));
  }, [userId, targetKind, targetId]);

  /** @param openTarget Destination propre à ce clic (liste de plusieurs animaux). */
  const open = async (context?: C, openTarget: PhotoTarget | undefined = target) => {
    if (!isNative()) {
      contextRef.current = context;
      inputRef.current?.click();
      return;
    }
    try {
      if (userId && openTarget) await rememberPhoto(userId, openTarget).catch(() => undefined);
      const blob = await pickNativePhoto({
        header: t('header'),
        camera: t('camera'),
        library: t('library'),
        cancel: t('cancel'),
      }).finally(() => forgetPhoto().catch(() => undefined));
      if (blob) await onFile(blob, context);
    } catch (err) {
      onError?.(isPhotoAccessDeniedError(err) ? t('accessDenied') : t('error'));
    }
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Remis à zéro tout de suite : choisir à nouveau le même fichier redéclenche `change`.
    event.target.value = '';
    const context = contextRef.current;
    contextRef.current = undefined;
    if (file) void onFile(file, context);
  };

  return { inputRef, open, onChange };
}
