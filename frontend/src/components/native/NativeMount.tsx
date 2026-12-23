'use client';

import dynamic from 'next/dynamic';
import { IS_MOBILE_BUILD } from '@/lib/platform';

// Import à la demande : le site ne télécharge ni Capacitor ni les fenêtres de l'app installée.
const NativeParts = dynamic(() => import('./NativeParts'), { ssr: false });

/** Monté une fois dans le layout racine ; rien sur le site. */
export function NativeMount() {
  return IS_MOBILE_BUILD ? <NativeParts /> : null;
}
