import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute/blocages', 'communityBlocksTitle');

export default function CommunityBlocksLayout({ children }: { children: ReactNode }) {
  return children;
}
