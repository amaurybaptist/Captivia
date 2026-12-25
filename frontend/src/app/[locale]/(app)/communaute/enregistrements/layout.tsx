import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute/enregistrements', 'communitySavedTitle');

export default function CommunitySavedLayout({ children }: { children: ReactNode }) {
  return children;
}
