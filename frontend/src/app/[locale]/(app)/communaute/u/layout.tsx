import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute', 'communityMemberTitle');

export default function CommunityMemberLayout({ children }: { children: ReactNode }) {
  return children;
}
