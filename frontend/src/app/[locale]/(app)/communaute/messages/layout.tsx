import type { ReactNode } from 'react';
import { communityMetadata } from '@/lib/community-metadata';

export const generateMetadata = communityMetadata('/communaute/messages', 'communityMessagesTitle');

export default function CommunityMessagesLayout({ children }: { children: ReactNode }) {
  return children;
}
