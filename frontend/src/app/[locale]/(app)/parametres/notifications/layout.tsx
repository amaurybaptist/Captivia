import type { ReactNode } from 'react';
import { settingsMetadata } from '@/lib/settings-metadata';

export const generateMetadata = settingsMetadata('/parametres/notifications', 'notificationsTitle');

export default function NotificationsLayout({ children }: { children: ReactNode }) {
  return children;
}
