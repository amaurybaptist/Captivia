import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute/decisions', 'communityDecisionsTitle');

export default function CommunityDecisionsLayout({ children }: { children: ReactNode }) {
  return children;
}
