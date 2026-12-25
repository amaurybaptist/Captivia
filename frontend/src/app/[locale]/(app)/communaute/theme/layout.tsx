import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute', 'communityTopicTitle');

export default function CommunityTopicLayout({ children }: { children: ReactNode }) {
  return children;
}
