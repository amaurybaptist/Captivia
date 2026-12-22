import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute', 'communityPostTitle');

export default function CommunityPostLayout({ children }: { children: ReactNode }) {
  return children;
}
