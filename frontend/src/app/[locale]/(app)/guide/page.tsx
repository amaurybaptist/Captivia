'use client';

import { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { LoadingPage } from '@/components/ui';
import { useRouter } from '@/i18n/navigation';

/** Ancienne adresse du concepteur : favoris et anciens liens arrivent à l'atelier, animal compris. */
function Redirect() {
  const router = useRouter();
  const params = useSearchParams();
  useEffect(() => {
    const animal = params.get('animal');
    router.replace(animal ? `/habitat?animal=${encodeURIComponent(animal)}` : '/habitat');
  }, [router, params]);
  return <LoadingPage />;
}

export default function GuideRedirectPage() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Redirect />
    </Suspense>
  );
}
