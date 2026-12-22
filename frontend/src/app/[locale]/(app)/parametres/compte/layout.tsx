import type { ReactNode } from 'react';
import { settingsMetadata } from '@/lib/settings-metadata';

export const generateMetadata = settingsMetadata('/parametres/compte', 'accountTitle');

export default function CompteLayout({ children }: { children: ReactNode }) {
  return children;
}
