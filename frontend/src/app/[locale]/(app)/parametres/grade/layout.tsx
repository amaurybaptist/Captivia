import type { ReactNode } from 'react';
import { settingsMetadata } from '@/lib/settings-metadata';

export const generateMetadata = settingsMetadata('/parametres/grade', 'gradeTitle');

export default function GradeLayout({ children }: { children: ReactNode }) {
  return children;
}
