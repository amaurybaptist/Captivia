import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute/regles', 'communityRulesTitle');

export default function CommunityRulesLayout({ children }: { children: ReactNode }) {
  return children;
}
