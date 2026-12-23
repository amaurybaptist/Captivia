import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute/moderation', 'communityModerationTitle');

export default function CommunityModerationLayout({ children }: { children: ReactNode }) {
  return children;
}
