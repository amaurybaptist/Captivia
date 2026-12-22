import type { ReactNode } from 'react';
import { settingsMetadata } from '@/lib/settings-metadata';

export const generateMetadata = settingsMetadata('/parametres/abonnement', 'subscriptionTitle');

export default function AbonnementLayout({ children }: { children: ReactNode }) {
  return children;
}
