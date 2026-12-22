'use client';

import { useEffect } from 'react';
import { useRouter } from '@/i18n/navigation';
import { APP_HOME_PATH } from '@/lib/config';

/** App mobile : pas de page d'accueil commerciale. Tout lien vers `/` arrive sur « Aujourd'hui ». */
export default function MobileHomePage() {
  const router = useRouter();
  useEffect(() => router.replace(APP_HOME_PATH), [router]);
  return null;
}
