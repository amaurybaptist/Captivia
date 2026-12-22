import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute/activite', 'communityActivityTitle');

export default function CommunityActivityLayout({ children }: { children: ReactNode }) {
  return children;
}
