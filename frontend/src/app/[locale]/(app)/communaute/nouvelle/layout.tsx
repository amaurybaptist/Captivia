import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute/nouvelle', 'communityComposeTitle');

export default function CommunityComposeLayout({ children }: { children: ReactNode }) {
  return children;
}
