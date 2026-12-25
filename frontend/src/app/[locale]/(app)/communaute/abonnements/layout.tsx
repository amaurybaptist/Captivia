import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute/abonnements', 'communityFollowingTitle');

export default function CommunityFollowingLayout({ children }: { children: ReactNode }) {
  return children;
}
