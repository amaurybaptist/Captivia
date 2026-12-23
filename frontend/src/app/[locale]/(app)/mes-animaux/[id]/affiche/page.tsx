'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import PosterView from './PosterView';

/** Web : /<locale>/mes-animaux/<id>/affiche. App mobile : voir mobile/app/[locale]/(app)/mes-animaux/affiche. */
export default function PosterPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense fallback={null}>
      <PosterView id={id} />
    </Suspense>
  );
}
