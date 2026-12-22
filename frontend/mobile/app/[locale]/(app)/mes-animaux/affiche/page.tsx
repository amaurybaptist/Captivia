'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import PosterView from '@/app/[locale]/(app)/mes-animaux/[id]/affiche/PosterView';

function PosterFromQuery() {
  const id = useSearchParams().get('id') ?? '';
  return <PosterView key={id} id={id} />;
}

/** App mobile : /<locale>/mes-animaux/affiche?id=<id> rend l'affiche web /<locale>/mes-animaux/<id>/affiche. */
export default function MobilePosterPage() {
  return (
    <Suspense fallback={null}>
      <PosterFromQuery />
    </Suspense>
  );
}
