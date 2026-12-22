import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute', 'communityTitle');

export default function CommunityLayout({ children }: { children: ReactNode }) {
  return children;
}
