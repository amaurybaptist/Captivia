'use client';

import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** Vrai si le système ne demande pas de réduire les animations. */
export const useMotionAllowed = () =>
  useSyncExternalStore(
    subscribe,
    () => !window.matchMedia?.(QUERY).matches,
    () => false,
  );
