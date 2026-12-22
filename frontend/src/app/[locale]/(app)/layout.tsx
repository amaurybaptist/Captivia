'use client';

import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { EmailVerificationBanner } from '@/components/EmailVerificationBanner';
import { InstallInvite } from '@/components/install/InstallApp';
import { LearnNav } from '@/components/LearnNav';
import { ConnectionBoundary } from '@/components/offline/ConnectionBoundary';

/**
 * Couche « application » (DESIGN.md § 6.1) : aujourd'hui, agenda, espèces, communauté, compte.
 * `AppShell` rend le rail (bureau), la barre d'onglets (mobile) et le `<main>` ; le bandeau de
 * vérification d'e-mail se place en tête du contenu, sous la barre haute.
 */
export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell>
      <EmailVerificationBanner />
      <ConnectionBoundary>
        <LearnNav />
        {children}
      </ConnectionBoundary>
      <InstallInvite />
    </AppShell>
  );
}
