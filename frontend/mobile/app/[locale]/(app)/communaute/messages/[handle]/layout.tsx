import type { ReactNode } from 'react';

/**
 * Overlay mobile, copié dans src/app par scripts/build-mobile.mjs le temps du build (jamais présent
 * dans le build web) : paramètre factice exigé par `output: 'export'`. L'app ouvre ces pages via
 * /communaute/messages?handle=… (la page liste y lit le paramètre) (src/lib/platform.ts, docs/MOBILE.md).
 */
export function generateStaticParams() {
  return [{ handle: '_' }];
}

export default function MobileCommunityConversationHandleLayout({ children }: { children: ReactNode }) {
  return children;
}
