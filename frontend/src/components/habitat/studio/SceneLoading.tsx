'use client';

import { useTranslations } from 'next-intl';
import { Skeleton, SkeletonGroup } from '@/components/ui';

/** Même place que la scène, le temps de charger la 3D. */
export function SceneLoading() {
  const t = useTranslations('habitatStudio');
  return (
    <SkeletonGroup label={t('scene.loading')} className="habitat-studio-canvas">
      <Skeleton className="size-full" />
    </SkeletonGroup>
  );
}

export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
