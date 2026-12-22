'use client';

import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { EmailVerificationBanner } from '@/components/EmailVerificationBanner';
import { LearnNav } from '@/components/LearnNav';
import { TimeZonePrompt } from '@/components/care/TimeZonePrompt';

/**
 * Couche « application » (DESIGN.md § 6.1) : mes animaux, agenda, paramètres, magasin.
 * `AppShell` rend le rail (bureau), la barre d'onglets (mobile) et le `<main>` ; le bandeau de
 * vérification d'e-mail et la question du fuseau se placent en tête du contenu, sous la barre haute.
 */
export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell>
      <EmailVerificationBanner />
      <TimeZonePrompt />
      <LearnNav />
      {children}
    </AppShell>
  );
}
