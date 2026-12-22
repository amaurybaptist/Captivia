import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute/profil', 'communityProfileTitle');

export default function CommunityProfileLayout({ children }: { children: ReactNode }) {
  return children;
}
