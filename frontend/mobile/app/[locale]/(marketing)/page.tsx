'use client';

import { useEffect } from 'react';
import { useRouter } from '@/i18n/navigation';

/** App mobile : pas de page de présentation, `/<locale>/` ouvre l'accueil de l'app. */
export default function MobileHomeRedirect() {
  const router = useRouter();
  useEffect(() => router.replace('/mes-animaux'), [router]);
  return null;
}
