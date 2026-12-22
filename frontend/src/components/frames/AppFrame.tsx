'use client';

import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { TimeZonePrompt } from '@/components/care/TimeZonePrompt';
import { EmailVerificationBanner } from '@/components/EmailVerificationBanner';
import { InstallInvite } from '@/components/install/InstallApp';
import { LearnNav } from '@/components/LearnNav';
import { ConnectionBoundary } from '@/components/offline/ConnectionBoundary';

/**
 * Couche « application » (DESIGN.md § 6.1) : aujourd'hui, agenda, espèces, communauté, compte.
 * `AppShell` rend le rail (bureau), la barre d'onglets (mobile) et le `<main>` ; le bandeau de
 * vérification d'e-mail et la question du fuseau se placent en tête du contenu, sous la barre haute.
 */
export function AppFrame({ children }: { children: ReactNode }) {
  return (
    <AppShell>
      <EmailVerificationBanner />
      <TimeZonePrompt />
      <ConnectionBoundary>
        <LearnNav />
        {children}
      </ConnectionBoundary>
      <InstallInvite />
    </AppShell>
  );
}
